-- Additive migration: Add optional idempotencyKey to tool_calls for idempotent write execution

ALTER TABLE "tool_calls" ADD COLUMN "idempotency_key" VARCHAR(128);

CREATE UNIQUE INDEX "tool_calls_user_id_mcp_tool_name_idempotency_key_key" ON "tool_calls"("user_id", "mcp_tool_name", "idempotency_key");
