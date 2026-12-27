"""Read-only CPU metrics. Never send a token to a URL supplied by a tenant."""
from datetime import UTC, datetime, timedelta
import math
import os
import re
from urllib.parse import urlencode

import boto3
import psycopg
from psycopg.rows import dict_row
from providers import connect
from providers.aws import CONFIG, assume


def read_cpu(job, reader, end):
    start=end-timedelta(minutes=12)
    native=job["native_id"]
    if job["provider"]=="AWS":
        if not re.fullmatch("i-[0-9a-f]{8,17}",native):
            raise ValueError()
        cloudwatch=reader.client("cloudwatch",region_name=job["region"],config=CONFIG)
        metric={"Namespace":"AWS/EC2","MetricName":"CPUUtilization",
                "Dimensions":[{"Name":"InstanceId","Value":native}]}
        point=cloudwatch.get_metric_data(StartTime=start,EndTime=end,ScanBy="TimestampDescending",
            MetricDataQueries=[{"Id":"cpu","MetricStat":{"Metric":metric,"Period":300,"Stat":"Average"}}])["MetricDataResults"][0]
        return point["Timestamps"][0],float(point["Values"][0])
    iso=lambda dt:dt.isoformat(timespec="seconds").replace("+00:00","Z")
    if job["provider"]=="Azure":
        if not re.fullmatch(re.escape(reader.base)+r"/resourceGroups/[\w-]+/providers/Microsoft.Compute/virtualMachines/[a-z0-9]+",native):
            raise ValueError()
        params=urlencode({"api-version":"2023-10-01","metricnames":"Percentage CPU","interval":"PT1M",
                          "aggregation":"Average","timespan":iso(start)+"/"+iso(end)})
        data=reader.call(native+"/providers/Microsoft.Insights/metrics?"+params)
        points=data["value"][0]["timeseries"][0]["data"]
        point=next(p for p in reversed(points) if p.get("average") is not None)
        return datetime.fromisoformat(point["timeStamp"]),float(point["average"])
    project=job["account"]
    prefix="https://compute.googleapis.com/compute/v1/projects/"+project
    if not re.fullmatch(re.escape(prefix)+r"/zones/[a-z0-9-]+/instances/[a-z0-9]+",native):
        raise ValueError()
    instance=int(reader.call(native)["id"])
    params=urlencode({"filter":f'metric.type="compute.googleapis.com/instance/cpu/utilization" AND resource.labels.instance_id="{instance}"',
                      "interval.startTime":iso(start),"interval.endTime":iso(end)})
    data=reader.call("https://monitoring.googleapis.com/v3/projects/"+project+"/timeSeries?"+params)
    point=data["timeSeries"][0]["points"][0]
    return datetime.fromisoformat(point["interval"]["endTime"]),float(point["value"]["doubleValue"])*100


def collect():
    if os.getenv("ALLOW_LIVE_CLOUDS")!="true" or os.environ["APP_ENV"]=="testing":
        return
    with psycopg.connect(os.environ["DATABASE_URL"],autocommit=True,row_factory=dict_row) as db:
        db.execute("SET ROLE inframesh_sync")
        jobs=db.execute("""SELECT c.id,c.azure_onboarded,c.link_id,c.provider,c.account,c.role_arn,c.external_id,c.tenant_id,c.client_id,
            c.project_number,c.service_account,c.workload_provider,c.org_id,r.id rid,r.native_id,r.region
            FROM cloud_connections c JOIN managed_resources r ON r.connection_id=c.id
            WHERE NOT c.mock AND c.authorized_at IS NOT NULL AND c.authorized_by IS NOT NULL
            AND r.kind='vm' AND r.state='running' AND (SELECT name FROM runtime_environment)=%s
            AND NOT EXISTS(SELECT FROM resource_metrics m WHERE m.resource_id=r.id AND m.metric='cpu_percent'
            AND m.observed_at>now()-interval '4 minutes') ORDER BY random() LIMIT 50""",(os.environ["APP_ENV"],)).fetchall()
        readers={}
        for job in jobs:
            try:
                if job["id"] not in readers:
                    readers[job["id"]]=assume(job,boto3.Session()) if job["provider"]=="AWS" else connect(job)
                now=datetime.now(UTC)
                observed,value=read_cpu(job,readers[job["id"]],now)
                if not math.isfinite(value) or not 0<=value<=100 or not now-timedelta(minutes=15)<=observed<=now:
                    continue
                db.execute("""INSERT INTO resource_metrics(org_id,resource_id,observed_at,metric,value)
                    SELECT org_id,%s,%s,'cpu_percent',%s FROM cloud_connections WHERE id=%s AND authorized_by IS NOT NULL AND authorized_at IS NOT NULL
                    ON CONFLICT DO NOTHING""",(job["rid"],observed,value,job["id"]))
            except Exception as exc:
                print("CPU sample unavailable",job["rid"],type(exc).__name__)
