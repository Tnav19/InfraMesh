import { Fleet, Connectivity, Zone } from "./InfrastructureLabs";
import { DataCluster, Pipeline, Registry } from "./DataLabs";
import { Governance, Billing, Signals, Enterprise } from "./EnterpriseLabs";
import {
  Delivery,
  Drift,
  Workloads,
  Functions,
  Copilot,
} from "./DeveloperLabs";
import { Vault } from "./Vault";
import { RecoveryPlan } from "./RecoveryPlan";
import type { Props } from "./bench";
export const exercises: Record<string, React.ComponentType<Props>> = {
  "Compute fleet": Fleet,
  "Object vault": Vault,
  "Database cluster": DataCluster,
  "Network routes": Connectivity,
  "DNS and edge": Zone,
  "Chart release": Workloads,
  "Function runtime": Functions,
  "Access review": Governance,
  Uptime: Signals,
  "Scenario billing": Billing,
  "Release pipeline": Delivery,
  "Configuration drift": Drift,
  "Agent desk": Copilot,
  "Recovery planner": RecoveryPlan,
  "Event workflows": Pipeline,
  "Model registry": Registry,
  "Provider services": Enterprise,
};
