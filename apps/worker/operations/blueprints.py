"""Versioned, first-party private workload templates. Only trusted operator bindings here."""
from hashlib import sha256
from pathlib import Path
import json
import ipaddress

REVISION = sha256(Path(__file__).read_bytes()).hexdigest()


def network(number):
    vpc = ipaddress.ip_network(f"10.{number}.0.0/16")
    return dict(cidr=str(vpc), **{k: str(ipaddress.ip_network((vpc.network_address + i*256,24)))
                for i,k in enumerate(("subnet_a","subnet_b","database_subnet"),1)})


def build(provider, kind, p, bindings):
    if kind not in ("container","function") or p["database"] not in ("none","postgres"):
        raise ValueError("Invalid topology")
    resources = {}
    def add(t, key="main", **fields):
        resources.setdefault(t,{})[key] = fields
        return "${"+t+"."+key+".id}"
    def ref(t, field):
        return "${"+t+".main."+field+"}"
    name="im"+p["id"][:18]
    region=p["region"]
    port=p["port"]
    image=p["artifact"]
    scale=p["replicas"]
    db=p["database"]=="postgres"
    days=p["backup_days"]
    b=bindings
    if provider=="aws":
        tags={"InfraMeshId":p["id"]}
        vpc=add("aws_vpc",cidr_block=p["cidr"],enable_dns_hostnames=True,tags=tags)
        routes=add("aws_route_table",vpc_id=vpc,tags=tags)
        subnets=[]
        for i,zone in enumerate(b["zones"]):
            if i>1: raise ValueError("Expected two zones")
            subnet=add("aws_subnet","zone"+str(i),vpc_id=vpc,availability_zone=zone,
                       cidr_block=p[("subnet_a","subnet_b")[i]],map_public_ip_on_launch=False,tags=tags)
            subnets.append(subnet)
            add("aws_route_table_association","route"+str(i),subnet_id=subnet,route_table_id=routes)
        if len(set(b["zones"]))!=2: raise ValueError("Separate availability zones required")
        sg=add("aws_security_group",vpc_id=vpc,tags=tags)
        def rule(direction,key,number,cidr):
            add("aws_vpc_security_group_"+direction+"_rule",key,security_group_id=sg,
                from_port=number,to_port=number,ip_protocol="tcp",cidr_ipv4=cidr)
        rule("ingress","http",port,p["cidr"])
        rule("egress","https",443,"0.0.0.0/0")
        rule("ingress","endpoints",443,p["cidr"])
        for service in ("ecr.api","ecr.dkr","logs"):
            add("aws_vpc_endpoint",service.replace(".","_"),vpc_id=vpc,service_name="com.amazonaws."+region+"."+service,
                vpc_endpoint_type="Interface",subnet_ids=subnets,security_group_ids=[sg],private_dns_enabled=True)
        add("aws_vpc_endpoint","s3",vpc_id=vpc,service_name="com.amazonaws."+region+".s3",route_table_ids=[routes])
        if kind=="container":
            cluster=add("aws_ecs_cluster",**{"name":name},tags=tags)
            task=add("aws_ecs_task_definition",family=name,cpu="256",memory="512",network_mode="awsvpc",
                execution_role_arn=b["execution_role"],task_role_arn=b["runtime_role"],requires_compatibilities=["FARGATE"],
                container_definitions=json.dumps([dict(name=name,image=image,essential=True,portMappings=[dict(containerPort=port)])]),tags=tags)
            add("aws_ecs_service",**{"name":name},cluster=cluster,task_definition=task,desired_count=scale,
                launch_type="FARGATE",wait_for_steady_state=True,
                network_configuration=[dict(subnets=subnets,security_groups=[sg],assign_public_ip=False)])
        else:
            add("aws_lambda_function",function_name=name,role=b["runtime_role"],package_type="Image",
                image_uri=image,reserved_concurrent_executions=scale,vpc_config=[dict(subnet_ids=subnets,security_group_ids=[sg])],
                environment=[dict(variables={"APP_PORT":str(port)})],tags=tags)
        if db:
            rule("egress","sql",5432,p["cidr"])
            dbsg=add("aws_security_group","database",vpc_id=vpc,tags=tags)
            add("aws_vpc_security_group_ingress_rule","sql",security_group_id=dbsg,referenced_security_group_id=sg,
                from_port=5432,to_port=5432,ip_protocol="tcp")
            add("aws_db_subnet_group",subnet_ids=subnets)
            add("aws_db_instance",identifier=name,engine="postgres",instance_class=b["database_class"],
                username="appadmin",manage_master_user_password=True,storage_encrypted=True,allocated_storage=30,
                backup_retention_period=days,publicly_accessible=False,db_subnet_group_name=ref("aws_db_subnet_group","name"),
                vpc_security_group_ids=[dbsg],final_snapshot_identifier=name+"-final",skip_final_snapshot=False)
    elif provider=="google":
        net=add("google_compute_network",**{"name":name},auto_create_subnetworks=False)
        for key in ("subnet_a","subnet_b"):
            add("google_compute_subnetwork",key,**{"name":name+"-"+key[-1]},network=net,region=region,
                ip_cidr_range=p[key],private_ip_google_access=True)
        add("google_compute_firewall",**{"name":name},network=net,source_ranges=[p["cidr"]],
            allow=[dict(protocol="tcp",ports=[str(port)])])
        template=dict(service_account=b["service_account"],scaling=[dict(max_instance_count=scale)],
            containers=[dict(image=image,ports=[dict(container_port=port)])],
            vpc_access=[dict(egress="PRIVATE_RANGES_ONLY",network_interfaces=[dict(network=net,
                subnetwork="${google_compute_subnetwork.subnet_a.id}")])])
        add("google_cloud_run_v2_service",**{"name":name},location=region,ingress="INGRESS_TRAFFIC_INTERNAL_ONLY",
            template=[template],deletion_protection=False,labels=dict(inframesh_id=p["id"],runtime=kind))
        if db:
            add("google_compute_global_address",**{"name":name},purpose="VPC_PEERING",address_type="INTERNAL",
                address=p["database_subnet"].split("/")[0],prefix_length=24,network=net)
            add("google_service_networking_connection",network=net,service="servicenetworking.googleapis.com",
                reserved_peering_ranges=[ref("google_compute_global_address","name")])
            add("google_sql_database_instance",**{"name":name},region=region,database_version="POSTGRES_16",
                depends_on=["google_service_networking_connection.main"],deletion_protection=False,
                settings=[dict(tier=b["database_class"],ip_configuration=[dict(ipv4_enabled=False,private_network=net)],
                    backup_configuration=[dict(enabled=True,backup_retention_settings=[dict(retained_backups=days)])])])
    elif provider=="azurerm":
        group=b["resource_group"]
        common=dict(resource_group_name=group,location=region)
        add("azurerm_virtual_network",**common,**{"name":name},address_space=[p["cidr"]])
        vname=ref("azurerm_virtual_network","name")
        subnet=add("azurerm_subnet",**{"name":"runtime"},resource_group_name=group,virtual_network_name=vname,
            address_prefixes=[p["subnet_a"]],delegation=[dict(name="apps",service_delegation=[dict(name="Microsoft.App/environments",actions=["Microsoft.Network/virtualNetworks/subnets/join/action"])])])
        add("azurerm_subnet","private",**{"name":"private"},resource_group_name=group,virtual_network_name=vname,address_prefixes=[p["subnet_b"]])
        nsg=add("azurerm_network_security_group",**common,**{"name":name})
        add("azurerm_network_security_rule",**{"name":"app"},resource_group_name=group,
            network_security_group_name=ref("azurerm_network_security_group","name"),priority=120,direction="Inbound",
            access="Allow",protocol="Tcp",source_port_range="*",destination_port_range=str(port),
            source_address_prefix=p["cidr"],destination_address_prefix=p["subnet_a"])
        add("azurerm_subnet_network_security_group_association",subnet_id=subnet,network_security_group_id=nsg)
        env=add("azurerm_container_app_environment",**common,**{"name":name},infrastructure_subnet_id=subnet,
            internal_load_balancer_enabled=True,workload_profile=[dict(name="Consumption",workload_profile_type="Consumption")])
        add("azurerm_container_app",**{"name":name},resource_group_name=group,container_app_environment_id=env,
            revision_mode="Single",tags=dict(InfraMeshId=p["id"],runtime=kind),
            identity=[dict(type="UserAssigned",identity_ids=[b["identity"]])],
            registry=[dict(server=b["registry"],identity=b["identity"])],
            template=[dict(max_replicas=scale,container=[dict(name=name,image=image,cpu=0.5,memory="1Gi")])],
            ingress=[dict(external_enabled=False,target_port=port,traffic_weight=[dict(latest_revision=True,percentage=100)])])
        if db:
            sub=add("azurerm_subnet","database",**{"name":"postgres"},resource_group_name=group,virtual_network_name=vname,
                address_prefixes=[p["database_subnet"]],delegation=[dict(name="sql",service_delegation=[
                    dict(name="Microsoft.DBforPostgreSQL/flexibleServers",actions=["Microsoft.Network/virtualNetworks/subnets/join/action"])])])
            zone=add("azurerm_private_dns_zone",**{"name":name+".postgres.database.azure.com"},resource_group_name=group)
            add("azurerm_private_dns_zone_virtual_network_link",**{"name":name},resource_group_name=group,
                private_dns_zone_name=ref("azurerm_private_dns_zone","name"),virtual_network_id=ref("azurerm_virtual_network","id"))
            add("azurerm_postgresql_flexible_server",**common,**{"name":name},version="16",sku_name=b["database_class"],
                delegated_subnet_id=sub,private_dns_zone_id=zone,public_network_access_enabled=False,storage_mb=32768,
                backup_retention_days=days,authentication=[dict(active_directory_auth_enabled=True,password_auth_enabled=False,tenant_id=b["tenant_id"])],
                depends_on=["azurerm_private_dns_zone_virtual_network_link.main"])
    else:
        raise ValueError("Unsupported provider")
    return resources
