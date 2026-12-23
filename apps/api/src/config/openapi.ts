import { API_V1_PREFIX, ApiErrorSchema, HealthStatusSchema } from "@lifeos/shared";
import { z, type ZodType } from "zod";

export interface OpenApiEndpointDef {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  tags: string[];
  summary: string;
  description?: string;
  security?: Array<Record<string, string[]>>;
  paramsSchema?: ZodType;
  querySchema?: ZodType;
  bodySchema?: ZodType;
  responses: Record<number, { description: string; schema?: ZodType }>;
}

export function zodToOpenApiSchema(schema: ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema, { unrepresentable: "any" }) as Record<string, unknown>;
  delete jsonSchema.$schema;
  return jsonSchema;
}

function buildParameters(
  paramsSchema?: ZodType,
  querySchema?: ZodType,
): Array<Record<string, unknown>> {
  const parameters: Array<Record<string, unknown>> = [];

  if (paramsSchema) {
    const schemaJson = zodToOpenApiSchema(paramsSchema);
    const props = (schemaJson.properties as Record<string, unknown> | undefined) ?? {};
    const required = new Set((schemaJson.required as string[] | undefined) ?? []);
    for (const [name, propSchema] of Object.entries(props)) {
      parameters.push({
        name,
        in: "path",
        required: required.has(name) || true,
        schema: propSchema,
      });
    }
  }

  if (querySchema) {
    const schemaJson = zodToOpenApiSchema(querySchema);
    const props = (schemaJson.properties as Record<string, unknown> | undefined) ?? {};
    const required = new Set((schemaJson.required as string[] | undefined) ?? []);
    for (const [name, propSchema] of Object.entries(props)) {
      parameters.push({
        name,
        in: "query",
        required: required.has(name),
        schema: propSchema,
      });
    }
  }

  return parameters;
}

export class OpenApiRegistry {
  private readonly endpoints: OpenApiEndpointDef[] = [];
  private readonly schemas = new Map<string, Record<string, unknown>>();

  registerSchema(name: string, schema: ZodType): void {
    this.schemas.set(name, zodToOpenApiSchema(schema));
  }

  registerEndpoint(endpoint: OpenApiEndpointDef): void {
    this.endpoints.push(endpoint);
  }

  buildDocument(): Record<string, unknown> {
    const paths: Record<string, Record<string, unknown>> = {};

    for (const ep of this.endpoints) {
      const openApiPath = ep.path.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
      const pathEntry = (paths[openApiPath] ??= {});
      const parameters = buildParameters(ep.paramsSchema, ep.querySchema);

      const responsesObj: Record<string, unknown> = {};
      for (const [statusStr, respDef] of Object.entries(ep.responses)) {
        responsesObj[statusStr] = {
          description: respDef.description,
          ...(respDef.schema
            ? {
                content: {
                  "application/json": {
                    schema: zodToOpenApiSchema(respDef.schema),
                  },
                },
              }
            : {}),
        };
      }

      pathEntry[ep.method] = {
        tags: ep.tags,
        summary: ep.summary,
        ...(ep.description ? { description: ep.description } : {}),
        ...(ep.security ? { security: ep.security } : { security: [{ BearerAuth: [] }] }),
        ...(parameters.length > 0 ? { parameters } : {}),
        ...(ep.bodySchema
          ? {
              requestBody: {
                required: true,
                content: {
                  "application/json": {
                    schema: zodToOpenApiSchema(ep.bodySchema),
                  },
                },
              },
            }
          : {}),
        responses: responsesObj,
      };
    }

    const componentSchemas: Record<string, unknown> = {
      ApiError: zodToOpenApiSchema(ApiErrorSchema),
      HealthStatus: zodToOpenApiSchema(HealthStatusSchema),
    };
    for (const [name, schema] of this.schemas.entries()) {
      componentSchemas[name] = schema;
    }

    return {
      openapi: "3.1.0",
      info: {
        title: "LifeOS API",
        version: "1.0.0",
        description:
          "RESTful API for LifeOS — AI-Powered Personal Operating System. All protected routes verify Clerk Bearer JWTs and isolate records strictly by authenticated userId.",
      },
      servers: [{ url: API_V1_PREFIX, description: "API v1" }],
      components: {
        securitySchemes: {
          BearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
            description: "Clerk Session JWT",
          },
        },
        schemas: componentSchemas,
      },
      paths,
    };
  }
}
