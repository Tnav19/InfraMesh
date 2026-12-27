#!/usr/bin/env bash
set -euo pipefail
: "${PREFIX:?}" "${REGISTRY:?}" "${ORIGIN:?}"
[[ "$ORIGIN" =~ ^https://[a-z0-9.-]+$ ]]
work=$(mktemp -d)
trap 'rm -f "$work"/*.json; rmdir "$work"' EXIT
declare -A previous next
for service in app worker; do
  aws ecs describe-services --cluster "$PREFIX" --services "$PREFIX-$service" --query 'services[0]' > "$work/$service.json"
  previous[$service]=$(jq -er '.taskDefinition' "$work/$service.json")
done
for service in migrate app worker; do
  family="$PREFIX-$service"
  aws ecs describe-task-definition --task-definition "${previous[$service]:-$family}" --query taskDefinition |
    jq -e --arg registry "$REGISTRY/$PREFIX" --slurpfile digests images.json '
      del(.taskDefinitionArn,.revision,.status,.requiresAttributes,.compatibilities,.registeredAt,.registeredBy,.deregisteredAt)
      | .containerDefinitions |= map(.name as $name |
        if ($digests[0][$name] | test("^sha256:[a-f0-9]{64}$")) then
        .image = ($registry+"/"+$name+"@"+$digests[0][$name])
        else error("missing image") end)' > "$work/task.json"
  next[$service]=$(aws ecs register-task-definition --cli-input-json "file://$work/task.json" --query taskDefinition.taskDefinitionArn --output text)
done
network=$(jq -ec '.networkConfiguration' "$work/app.json")
task=$(aws ecs run-task --cluster "$PREFIX" --launch-type FARGATE --task-definition "${next[migrate]}" --network-configuration "$network" --query 'tasks[0].taskArn' --output text)
[[ "$task" == arn:* ]]
aws ecs wait tasks-stopped --cluster "$PREFIX" --tasks "$task"
test "$(aws ecs describe-tasks --cluster "$PREFIX" --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)" = 0

roll() {
  aws ecs update-service --cluster "$PREFIX" --service "$PREFIX-$1" --task-definition "$2" --query service.serviceArn --output text
}
rollback() {
  trap - ERR
  for s in app worker; do roll "$s" "${previous[$s]}" || echo "::error::Manual rollback required for $s"; done
}
trap rollback ERR
for s in app worker; do roll "$s" "${next[$s]}"; done
aws ecs wait services-stable --cluster "$PREFIX" --services "$PREFIX-app" "$PREFIX-worker"
for s in app worker; do
  test "$(aws ecs describe-services --cluster "$PREFIX" --services "$PREFIX-$s" --query 'services[0].taskDefinition' --output text)" = "${next[$s]}"
done
curl -fsS --max-time 15 --retry 5 "$ORIGIN/ready" | jq -e '.status=="ready" and .database=="ok"'
curl -fsS --max-time 15 "$ORIGIN/" -o /dev/null
trap - ERR
