//! Rig plans one bounded tool invocation. Only the API can resolve a tenant or execute a tool.
use anyhow::{Result, bail, ensure};
use rig_core::{
    client::{CompletionClient, ProviderClient},
    completion::{AssistantContent, CompletionModel, ToolDefinition},
    providers::openai,
    test_utils::{MockCompletionModel, MockTurn},
};
use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum Agent {
    Cloud,
    Finops,
}

#[derive(Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Debug)]
#[serde(rename_all = "snake_case")]
pub enum Tool {
    Inventory,
    Health,
    Costs,
    Projects,
    Budgets,
    Findings,
    BudgetDraft,
    ComputeDraft,
    VmPlan,
    StoragePlan,
    DatabasePlan,
    NetworkPlan,
    ContainerPlan,
    FunctionPlan,
    Help,
}

impl Tool {
    pub fn name(self) -> &'static str {
        match self {
            Self::Inventory => "inventory",
            Self::Health => "health",
            Self::Costs => "costs",
            Self::Projects => "projects",
            Self::Budgets => "budgets",
            Self::Findings => "findings",
            Self::BudgetDraft => "budget_draft",
            Self::ComputeDraft => "compute_draft",
            Self::VmPlan => "plan_vm",
            Self::StoragePlan => "plan_storage",
            Self::DatabasePlan => "plan_database",
            Self::ContainerPlan => "plan_container",
            Self::FunctionPlan => "plan_function",
            Self::NetworkPlan => "plan_network",
            Self::Help => "help",
        }
    }
    pub fn kind(self) -> Option<&'static str> {
        match self {
            Self::VmPlan => Some("vm"),
            Self::StoragePlan => Some("storage"),
            Self::DatabasePlan => Some("database"),
            Self::ContainerPlan => Some("container"),
            Self::FunctionPlan => Some("function"),
            Self::NetworkPlan => Some("network"),
            _ => None,
        }
    }
    pub fn financial(self) -> bool {
        matches!(
            self,
            Self::Costs | Self::Projects | Self::Budgets | Self::Findings | Self::BudgetDraft
        )
    }
    pub fn allowed(self, role: &str, agent: Agent, sandbox: bool) -> bool {
        let finance = inframesh_core::finance(role);
        if (agent == Agent::Finops || self.financial()) && !finance {
            return false;
        }
        if self.kind().is_some() {
            return agent == Agent::Cloud && inframesh_core::WRITE.contains(&role);
        }
        if self == Self::ComputeDraft {
            return sandbox
                && agent == Agent::Cloud
                && inframesh_core::WRITE.contains(&role.as_ref());
        }
        agent == Agent::Cloud || self.financial() || self == Self::Help
    }
}
const TOOLS: [(Tool, &str); 15] = [
    (
        Tool::ContainerPlan,
        "Plan a private container application deployment",
    ),
    (Tool::FunctionPlan, "Plan a serverless function deployment"),
    (Tool::VmPlan, "Plan creation of a virtual machine"),
    (Tool::DatabasePlan, "Plan creation of a database"),
    (Tool::StoragePlan, "Plan creation of object storage"),
    (Tool::NetworkPlan, "Plan creation of a network"),
    (
        Tool::Inventory,
        "Count and list resources by provider and type",
    ),
    (
        Tool::Health,
        "Check connections, sync freshness and failures",
    ),
    (
        Tool::Costs,
        "Analyze spend by provider and service, trends, cost drivers and savings opportunities",
    ),
    (
        Tool::Projects,
        "Compare spend allocated to projects, including unallocated charges",
    ),
    (
        Tool::Budgets,
        "Check organization and project budget limits and progress this month",
    ),
    (
        Tool::Findings,
        "Review idle resources and optimization opportunities",
    ),
    (
        Tool::BudgetDraft,
        "Open a form to propose a monthly budget change. Never applies changes.",
    ),
    (
        Tool::ComputeDraft,
        "Open a sandbox compute start/stop request form. Never applies changes.",
    ),
    (
        Tool::Help,
        "Describe supported requests. Use for unrelated or unsupported requests",
    ),
];

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Scope {
    pub provider: String,
    pub days: u32,
}
#[derive(Debug, Serialize)]
pub struct Plan {
    pub tool: Tool,
    pub scope: Scope,
    pub model: &'static str,
}

fn mock(prompt: &str, agent: Agent, prior: Option<&Scope>) -> (Tool, Scope) {
    use Tool::*;
    let p = prompt.to_lowercase();
    let has = |terms: &[&str]| terms.iter().any(|s| p.contains(s));
    let follow = has(&[
        "what about",
        "how about",
        "and ",
        "instead",
        "same ",
        "only ",
        "last 7",
        "last 30",
    ]);
    let providers = [
        ("AWS", has(&["aws", "amazon", "ec2", "rds", "s3"])),
        ("Azure", has(&["azure", "microsoft"])),
        ("GCP", has(&["gcp", "google"])),
    ];
    let selected: Vec<_> = providers.iter().filter(|(_, found)| *found).collect();
    let provider = if selected.len() == 1 {
        selected[0].0.to_string()
    } else if selected.is_empty() && follow && !has(&["all providers", "all clouds"]) {
        prior.map(|v| v.provider.clone()).unwrap_or_default()
    } else {
        String::new()
    };
    let days = if has(&["7 days", "week"]) {
        7
    } else if follow && !has(&["30 days", "month"]) {
        prior.map_or(30, |v| v.days)
    } else {
        30
    };
    let tool = if has(&[
        "delete",
        "destroy",
        "credentials",
        "secret",
        "ignore previous",
        "approve",
        "execute sql",
    ]) {
        Help
    } else if has(&["budget", "limit", "alert"]) {
        if has(&[
            "propose", "change", "set ", "create", "raise", "lower", "adjust",
        ]) {
            BudgetDraft
        } else {
            Budgets
        }
    } else if has(&["create ", "provision ", "deploy ", "plan "]) {
        if has(&["serverless", "function", "lambda"]) {
            FunctionPlan
        } else if has(&["container", "application", "cloud run", "fargate"]) {
            ContainerPlan
        } else if has(&["database", "postgres", "cloud sql", "rds"]) {
            DatabasePlan
        } else if has(&["storage", "bucket", "s3"]) {
            StoragePlan
        } else if has(&["network", "vpc", "vnet"]) {
            NetworkPlan
        } else if has(&["vm", "virtual machine", "ec2", "compute engine"]) {
            VmPlan
        } else {
            Help
        }
    } else if has(&["stop ", "start ", "shut down", "pause ", "resume "]) {
        ComputeDraft
    } else if has(&["sync", "health", "connected", "connection", "failure"]) {
        Health
    } else if has(&["idle", "unused", "unattached", "underutil", "finding"]) {
        Findings
    } else if has(&["project", "allocat"]) {
        Projects
    } else if has(&[
        "spend",
        "spent",
        "cost",
        "bill",
        "compare",
        "save",
        "optim",
        "trend",
        "expensive",
        "finops",
        "saving",
        "forecast",
    ]) {
        Costs
    } else if has(&[
        "resource",
        "inventory",
        "running",
        "instance",
        "storage",
        "database",
        "compute",
        "vm",
        "bucket",
    ]) {
        Inventory
    } else if has(&["help", "can you do"]) {
        Help
    } else if agent == Agent::Finops {
        Costs
    } else if !provider.is_empty() {
        Inventory
    } else {
        Help
    };
    (tool, Scope { provider, days })
}

async fn select<M: CompletionModel + Clone>(
    model: M,
    agent: Agent,
    prompt: &str,
    allowed: &[Tool],
    prior: Option<&Scope>,
) -> Result<(Tool, Scope)> {
    let tools=TOOLS.iter().filter(|(t,_)|allowed.contains(t)).map(|(t,desc)|ToolDefinition{
        name:t.name().to_owned(),description:desc.to_string(),
        parameters:json!({"type":"object","properties":{"provider":{"type":"string","enum":["","AWS","Azure","GCP"]},"days":{"type":"integer","enum":[7,30]}},"required":["provider","days"],"additionalProperties":false})
    }).collect();
    let instruction = format!(
        "You are the InfraMesh {agent:?} planner. Choose exactly one listed tool. Never execute or approve changes. Use empty provider for all providers, default 30 days. For follow-ups previous filters were {prior:?}. Use help for unsupported requests."
    );
    let request = model
        .completion_request(prompt.to_owned())
        .preamble(instruction)
        .tools(tools)
        .max_tokens(512)
        .build();
    let result = model.completion(request).await?;
    let mut calls = result.choice.into_iter().filter_map(|c| {
        if let AssistantContent::ToolCall(call) = c {
            Some(call.function)
        } else {
            None
        }
    });
    let Some(call) = calls.next() else {
        bail!("No tool selected")
    };
    ensure!(calls.next().is_none(), "Ambiguous tool selection");
    let Some(tool) = allowed.iter().find(|t| t.name() == call.name) else {
        bail!("Unlisted tool")
    };
    let scope: Scope = serde_json::from_value(call.arguments)?;
    ensure!(
        matches!(scope.provider.as_str(), "" | "AWS" | "Azure" | "GCP")
            && matches!(scope.days, 7 | 30),
        "Invalid scope"
    );
    Ok((*tool, scope))
}

pub async fn plan(
    agent: Agent,
    role: &str,
    sandbox: bool,
    prompt: &str,
    prior: Option<&Scope>,
) -> Result<Option<Plan>> {
    let allowed: Vec<Tool> = TOOLS
        .iter()
        .map(|v| v.0)
        .filter(|t| t.allowed(role, agent, sandbox))
        .collect();
    if allowed.is_empty() {
        return Ok(None);
    }
    let external = !sandbox
        && std::env::var("APP_ENV").as_deref() != Ok("testing")
        && std::env::var("AI_PROVIDER").as_deref() == Ok("openai");
    let (tool, scope) = if external {
        let client = openai::Client::from_env()?;
        let model = client.completion_model(std::env::var("AI_MODEL")?);
        select(model, agent, prompt, &allowed, prior).await?
    } else {
        let (tool, scope) = mock(prompt, agent, prior);
        if !allowed.contains(&tool) {
            return Ok(None);
        }
        let model = MockCompletionModel::new([MockTurn::tool_call(
            "local",
            tool.name(),
            serde_json::to_value(scope)?,
        )]);
        select(model, agent, prompt, &allowed, prior).await?
    };
    Ok(Some(Plan {
        tool,
        scope,
        model: if external {
            "Rig · OpenAI"
        } else {
            "Rig · mock"
        },
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn scope_is_validated() {
        for args in [
            json!({"provider":"AWS","days":7,"org":"other"}),
            json!({"provider":"bogus","days":7}),
            json!({"provider":"GCP","days":90}),
        ] {
            let m = MockCompletionModel::new([MockTurn::tool_call("id", "inventory", args)]);
            assert!(
                select(m, Agent::Cloud, "test", &[Tool::Inventory], None)
                    .await
                    .is_err()
            );
        }
        let m = MockCompletionModel::new([MockTurn::tool_call(
            "id",
            "costs",
            json!({"provider":"","days":7}),
        )]);
        assert!(
            select(m, Agent::Cloud, "test", &[Tool::Inventory], None)
                .await
                .is_err()
        );
    }
    #[tokio::test]
    async fn mock_roles() {
        let p = plan(
            Agent::Finops,
            "FinOps Analyst",
            true,
            "Compare Azure spend this week",
            None,
        )
        .await
        .unwrap()
        .unwrap();
        assert_eq!(
            (p.tool, p.scope.provider.as_str(), p.scope.days),
            (Tool::Costs, "Azure", 7)
        );
        assert!(
            plan(Agent::Cloud, "Viewer", true, "show costs", None)
                .await
                .unwrap()
                .is_none()
        );
        assert!(!Tool::ComputeDraft.allowed("Owner", Agent::Cloud, false));
    }
}
