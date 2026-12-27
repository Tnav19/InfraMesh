export const providers = ["AWS", "Azure", "GCP"];
export type Account = {
  provider: string;
  link_id: string;
  link_name: string;
  mock: boolean;
  authorized_at: string | null;
  id: string;
  name: string;
  account: string;
  role_arn?: string;
  external_id?: string;
  regions: string[];
  status: string;
  next_sync: string | null;
  retrying: boolean;
  sync_history: {
    started: string | null;
    finished: string;
    status: string;
    resources: number | null;
    billing_updated: boolean;
    issues: string[];
  }[];
  inventory_at: string | null;
  costs_at: string | null;
  count: number;
  errors: Record<string, string>;
};
export type Resource = {
  provider: string;
  category: string;
  account: string;
  id: string;
  region: string;
  name: string;
  kind: string;
  state: string;
  service: string;
};
export type Day = {
  date: string;
  service: string;
  amount: string;
  estimated: boolean;
};
export type Cost = { account: string; days: Day[]; updated: string };
export const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const date = (s: string | null) =>
  s ? new Date(s).toLocaleString() : "Never";
export function template(a: Account) {
  const arn = a.role_arn!,
    path = arn.split(":role/")[1],
    RoleName = path.split("/").at(-1);
  const policy = {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: [
          "ec2:DescribeInstances",
          "ec2:DescribeVolumes",
          "ec2:DescribeAddresses",
          "ec2:DescribeVpcs",
          "s3:ListAllMyBuckets",
          "s3:GetBucketLocation",
          "rds:DescribeDBInstances",
          "dynamodb:ListTables",
          "lambda:ListFunctions",
          "ecs:ListClusters",
          "eks:ListClusters",
          "elasticloadbalancing:DescribeLoadBalancers",
          "ce:GetCostAndUsage",
          "cloudwatch:GetMetricData",
        ],
        Resource: "*",
      },
    ],
  };
  const trust = {
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: { AWS: { Ref: "InfraMeshPrincipal" } },
        Action: "sts:AssumeRole",
        Condition: { StringEquals: { "sts:ExternalId": a.external_id } },
      },
    ],
  };
  return (
    "data:application/json;charset=utf-8," +
    encodeURIComponent(
      JSON.stringify(
        {
          AWSTemplateFormatVersion: "2010-09-09",
          Parameters: {
            InfraMeshPrincipal: {
              Type: "String",
              Description: "Exact worker IAM role ARN",
              AllowedPattern: "arn:aws:iam::[0-9]{12}:role/.+",
            },
          },
          Resources: {
            ReadOnlyRole: {
              Type: "AWS::IAM::Role",
              Properties: {
                RoleName,
                Path: "/" + path.slice(0, path.lastIndexOf("/") + 1),
                AssumeRolePolicyDocument: trust,
                Policies: [
                  { PolicyName: "InfraMeshReadOnly", PolicyDocument: policy },
                ],
              },
            },
          },
        },
        null,
        2,
      ),
    )
  );
}
