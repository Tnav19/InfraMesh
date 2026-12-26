// Each entry opens either an interactive tool or an approval-backed service plan.
export const core = [
  "Spend, inventory and monthly limits",
  "Connected sample accounts and imports",
  "Search and filter inventory",
  "Private container and PostgreSQL",
  "Approve, decline and roll back",
  "Monthly limits and warnings",
  "Guided cloud questions",
  "Isolated restore drills",
  "Subnets and firewall tests",
  "Latency and open alerts",
  "Daily spend and projections",
  "Savings opportunities",
  "Storage access review",
  "Download CSV",
  "Create a project",
  "Preview role changes",
];
export const coreOrder = [0, 1, 2, 9, 10, 11, 12, 13, 14, 15, 3, 4, 5, 6, 7, 8];
export const tools = [
  [
    "Virtual machines",
    "Choose an image, disk, network and compute size",
    "Compute",
  ],
  [
    "Cloud shell",
    "Try read-only commands against the demo inventory",
    "Compute",
  ],
  [
    "Storage explorer",
    "Upload, copy, version and download local files",
    "Data",
  ],
  ["Database studio", "Run sample queries and inspect schemas", "Data"],
  [
    "Kubernetes",
    "Create a cluster, scale replicas and inspect pods",
    "Compute",
  ],
  [
    "Source deployments",
    "Build a sample repository and stage a release",
    "DevOps",
  ],
  [
    "Architecture designer",
    "Connect infrastructure and export a Terraform JSON model",
    "DevOps",
  ],
  [
    "Logs and traces",
    "Investigate errors and follow request traces",
    "Operations",
  ],
  ["Price comparison", "Compare sample hourly rates and commitments", "FinOps"],
  ["Policy simulator", "Preview least-privilege permissions", "Security"],
  [
    "Recovery runbook",
    "Practice replication, recovery and failback",
    "Operations",
  ],
  ["AI planner", "Translate a request into a reviewed deployment", "DevOps"],
  [
    "Workspace settings",
    "Save favorites, layout, notes and preferences",
    "Workspace",
  ],
  [
    "Account onboarding",
    "Check sample permissions and import inventory",
    "Workspace",
  ],
  [
    "Incident response",
    "Triage an outage and record remediation",
    "Operations",
  ],
] as const;
export type Recipe = {
  title: string;
  group: string;
  native: string[];
  fields: Record<string, string[]>;
  base: number;
};
function service(
  group: string,
  title: string,
  native: string,
  base: number,
  fields: Recipe["fields"],
): Recipe {
  return { group, title, native: native.split("|"), base, fields };
}
const duration = ["7 days", "14 days", "30 days"];
const scope = ["Project", "Account", "Organization"];
const privateAccess = ["Private", "Authenticated"];
const providers = ["AWS", "Azure", "Google Cloud"];
export const recipes = [
  service(
    "Compute",
    "VM operations",
    "EC2|Virtual Machines|Compute Engine",
    0,
    {
      Operation: [
        "Start",
        "Stop",
        "Restart",
        "Resize",
        "Attach disk",
        "Detach disk",
        "Attach network interface",
        "Reserve public IP",
        "Rotate SSH key",
        "Create image",
        "Change zone",
        "Enable boot diagnostics",
        "Install monitoring agent",
        "Configure startup profile",
        "Delete",
      ],
      Target: ["web-01", "worker-02"],
      Profile: ["Standard", "Memory optimized", "Compute optimized"],
    },
  ),
  service(
    "Compute",
    "Auto scaling",
    "Auto Scaling|Scale Sets|Managed instance groups",
    28,
    {
      Minimum: ["1", "2"],
      Maximum: ["3", "5", "10"],
      Trigger: ["CPU above 70%", "Queue depth above 100"],
    },
  ),
  service(
    "Compute",
    "Serverless functions",
    "Lambda|Functions|Cloud Run functions",
    6,
    {
      Runtime: ["Python", "Node.js", "Custom image"],
      Trigger: ["HTTP", "Queue", "Schedule"],
      Memory: ["512 MB", "1 GB", "2 GB"],
    },
  ),
  service("Compute", "Container registry", "ECR|ACR|Artifact Registry", 5, {
    Visibility: privateAccess,
    Retention: duration,
    Scanning: ["On push", "Daily"],
  }),
  service("Data", "Storage policies", "S3|Blob Storage|Cloud Storage", 3, {
    Lifecycle: [
      "Cool after 30 days",
      "Archive after 90 days",
      "Expire after 365 days",
    ],
    Replication: ["Same region", "Cross region"],
    Versioning: ["Enabled", "Suspended"],
    Encryption: ["Managed key", "Customer key"],
    Hosting: ["Disabled", "Private static site"],
  }),
  service("Data", "Managed databases", "RDS|Azure Database|Cloud SQL", 45, {
    Engine: ["PostgreSQL 16", "MySQL 8", "SQL Server"],
    Replicas: ["0", "1", "2"],
    Availability: ["Single zone", "Multi zone"],
    Retention: duration,
    Storage: ["100 GB", "Auto grow to 500 GB"],
    Pooling: ["Enabled", "Disabled"],
  }),
  service("Data", "Database maintenance", "RDS|Azure Database|Cloud SQL", 0, {
    Task: [
      "Upgrade engine",
      "Rotate password",
      "Create user",
      "Restore point in time",
      "Create replica",
      "Migrate schema",
    ],
    Database: ["orders", "analytics"],
    Window: ["02:00 UTC", "04:00 UTC"],
  }),
  service("Data", "Cache", "ElastiCache|Managed Redis|Memorystore", 22, {
    Memory: ["1 GB", "4 GB", "16 GB"],
    Failover: ["Automatic", "Manual"],
  }),
  service("Data", "NoSQL", "DynamoDB|Cosmos DB|Firestore", 12, {
    Partition: ["Tenant", "Customer", "Product"],
    Capacity: ["On demand", "Provisioned"],
  }),
  service("Data", "Data warehouse", "Redshift|Synapse|BigQuery", 60, {
    Dataset: ["Orders", "Telemetry"],
    Partition: ["Day", "Month"],
    Retention: duration,
  }),
  service("Data", "Data pipelines", "Glue|Data Factory|Dataflow", 10, {
    Input: ["Orders", "Events"],
    Output: ["Warehouse", "Object storage"],
    Schedule: ["Hourly", "Daily"],
  }),
  service("Networking", "Subnets and routes", "VPC|Virtual Network|VPC", 0, {
    Subnet: ["10.44.1.0/24", "10.44.2.0/24"],
    Gateway: ["NAT", "Internet", "Private endpoint", "VPN"],
    Destination: ["Default route", "Shared services"],
    FlowLogs: ["Enabled", "Disabled"],
  }),
  service(
    "Networking",
    "Firewall and ACLs",
    "Security Groups|Network Security Groups|Firewall",
    0,
    {
      Direction: ["Ingress", "Egress"],
      Source: ["Private subnet", "Load balancer", "VPN"],
      Port: ["443", "8080", "5432"],
      Decision: ["Allow", "Deny"],
    },
  ),
  service(
    "Networking",
    "Load balancing",
    "ALB|Application Gateway|Cloud Load Balancing",
    18,
    {
      Protocol: ["HTTPS", "TCP"],
      Health: ["/health", "/ready"],
      Strategy: ["Round robin", "Weighted"],
    },
  ),
  service(
    "Networking",
    "DNS and certificates",
    "Route 53|Azure DNS|Cloud DNS",
    2,
    {
      Record: ["A", "CNAME", "TXT"],
      Zone: ["internal.example", "demo.example"],
      TLS: ["Managed certificate", "Imported certificate"],
    },
  ),
  service(
    "Networking",
    "Private connectivity",
    "Direct Connect|ExpressRoute|Cloud Interconnect",
    50,
    {
      Link: ["VPN", "Peering", "Dedicated circuit", "Cross-cloud tunnel"],
      Peer: providers,
      Encryption: ["IPsec", "TLS"],
    },
  ),
  service(
    "Networking",
    "Edge protection",
    "CloudFront|Front Door|Cloud CDN",
    15,
    {
      CDN: ["Static assets", "API responses"],
      WAF: ["Monitor", "Block"],
      DDoS: ["Standard", "Enhanced"],
    },
  ),
  service("Security", "Identity lifecycle", "IAM|Entra ID|Cloud IAM", 0, {
    Identity: ["User", "Group", "Service account", "Custom role"],
    Action: [
      "Create",
      "Grant temporary access",
      "Revoke",
      "Review",
      "Sync SCIM",
    ],
    Scope: scope,
  }),
  service(
    "Security",
    "Secrets and keys",
    "Secrets Manager|Key Vault|Secret Manager",
    3,
    {
      Type: ["Application secret", "Encryption key", "Certificate"],
      Rotation: duration,
      Access: ["Workload only", "Backup operator"],
    },
  ),
  service(
    "Security",
    "Compliance scans",
    "Security Hub|Defender for Cloud|Security Command Center",
    8,
    {
      Scope: scope,
      Checks: [
        "Public exposure",
        "Encryption",
        "Access review",
        "Backup coverage",
      ],
      Schedule: ["Daily", "Weekly"],
    },
  ),
  service("Integration", "Messaging", "SQS|Service Bus|Pub/Sub", 4, {
    Delivery: ["Queue", "Publish and subscribe"],
    Retries: ["3", "5"],
    DeadLetter: ["Enabled", "Disabled"],
  }),
  service("Integration", "Events", "EventBridge|Event Grid|Eventarc", 2, {
    Event: ["Deployment failed", "Budget exceeded", "Object created"],
    Target: ["Function", "Queue", "Webhook"],
  }),
  service(
    "Integration",
    "API gateway",
    "API Gateway|API Management|Apigee",
    10,
    {
      Authentication: ["OIDC", "Managed identity"],
      Limit: ["100 rpm", "1000 rpm"],
      Path: ["/orders", "/catalog"],
    },
  ),
  service(
    "Integration",
    "Workflows",
    "Step Functions|Logic Apps|Workflows",
    5,
    {
      Trigger: ["Schedule", "Event"],
      Action: ["Run backup", "Rebuild index", "Generate report"],
    },
  ),
  service(
    "AI",
    "Machine learning",
    "SageMaker|Azure Machine Learning|Vertex AI",
    90,
    {
      Task: ["Training", "Inference"],
      Compute: ["CPU", "GPU"],
      Dataset: ["Sample demand", "Sample usage"],
    },
  ),
  service("AI", "Model endpoints", "Bedrock|Azure OpenAI|Vertex AI", 25, {
    Task: ["Summarization", "Classification", "Embeddings"],
    Access: privateAccess,
  }),
  service(
    "Operations",
    "Backup vault",
    "AWS Backup|Backup Vault|Backup and DR",
    8,
    {
      Policy: ["Daily", "Hourly"],
      Retention: duration,
      Immutability: ["Locked", "Unlocked"],
      Replication: ["Local", "Cross region"],
    },
  ),
  service(
    "Operations",
    "Alerts and uptime",
    "CloudWatch|Azure Monitor|Cloud Monitoring",
    4,
    {
      Signal: [
        "HTTP uptime",
        "CPU",
        "Memory",
        "Disk",
        "Network",
        "Latency",
        "Errors",
        "Cost anomaly",
      ],
      Channel: ["Email", "Slack", "Teams", "PagerDuty"],
      Interval: ["1 minute", "5 minutes"],
    },
  ),
  service(
    "DevOps",
    "Infrastructure workspaces",
    "CloudFormation|Bicep|Infrastructure Manager",
    0,
    {
      Action: [
        "Import Terraform project",
        "Publish module",
        "Preview state",
        "Review drift",
        "Repair drift",
        "Clone environment",
        "Open pull request",
      ],
      Environment: ["Development", "Staging", "Production"],
      Revision: ["v1", "v2"],
    },
  ),
  service(
    "FinOps",
    "Commitment planning",
    "Savings Plans|Reservations|Committed use",
    0,
    {
      Term: ["One year", "Three years"],
      Coverage: ["25%", "50%", "75%"],
      Allocation: ["Project", "Namespace", "Service"],
    },
  ),
];
export const catalog = 16;
export const titles = [
  ...tools.map((t) => t[0]),
  ...recipes.map((t) => t.title),
];
export const pageOf = (title: string) => catalog + 1 + titles.indexOf(title);
