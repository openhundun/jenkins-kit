import { z } from "zod";
import type { BuildCause, BuildParameterValue, JobBuildRef } from "@/lib/history";
import type { JobParamDefinition } from "@/lib/job";

export type JobNode = {
    name: string;
    url?: string | undefined;
    color?: string | undefined;
    _class?: string | undefined;
    jobs?: JobNode[] | undefined;
    lastBuild?: JobBuildRef | null | undefined;
};

export const jobBuildRefSchema: z.ZodType<JobBuildRef> = z
    .object({
        building: z.boolean(),
        number: z.number(),
        result: z.string().nullable(),
        timestamp: z.number().optional(),
    })
    .loose();

export const jobNodeSchema: z.ZodType<JobNode> = z.lazy(() =>
    z
        .object({
            _class: z.string().optional(),
            color: z.string().optional(),
            jobs: z.array(jobNodeSchema).optional(),
            lastBuild: jobBuildRefSchema.nullable().optional(),
            name: z.string(),
            url: z.string().optional(),
        })
        .loose(),
);

export const jobListResponseSchema = z.object({ jobs: z.array(jobNodeSchema) }).loose();

export const jobParamsResponseSchema = z
    .object({
        property: z
            .array(
                z
                    .object({
                        parameterDefinitions: z
                            .array(
                                z
                                    .object({
                                        choices: z.array(z.string()).optional(),
                                        defaultParameterValue: z.object({ value: z.unknown() }).loose().optional(),
                                        name: z.string(),
                                        type: z.string(),
                                    })
                                    .loose(),
                            )
                            .optional(),
                    })
                    .loose(),
            )
            .optional(),
    })
    .loose();

export const looseActionSchema = z.record(z.string(), z.unknown()).nullable();

export const buildListResponseSchema = z
    .object({
        builds: z.array(
            z
                .object({
                    actions: z.array(looseActionSchema).optional(),
                    building: z.boolean(),
                    duration: z.number().optional(),
                    number: z.number(),
                    result: z.string().nullable(),
                    timestamp: z.number().optional(),
                    url: z.string().optional(),
                })
                .loose(),
        ),
    })
    .loose();

export const jobDetailResponseSchema = z
    .object({
        allBuilds: buildListResponseSchema.shape.builds.optional(),
        builds: buildListResponseSchema.shape.builds.optional(),
        property: jobParamsResponseSchema.shape.property,
    })
    .loose();

export const buildDetailResponseSchema = z
    .object({
        actions: z.array(looseActionSchema).optional(),
        building: z.boolean(),
        builtOn: z.string().optional(),
        duration: z.number().optional(),
        number: z.number(),
        result: z.string().nullable(),
        timestamp: z.number().optional(),
        url: z.string().optional(),
    })
    .loose();

export const whoAmIResponseSchema = z.object({ authenticated: z.boolean(), name: z.string() }).loose();

const causeActionSchema = z.object({ causes: z.array(z.record(z.string(), z.unknown())) }).loose();
const parameterActionSchema = z.object({ parameters: z.array(z.record(z.string(), z.unknown())) }).loose();

export function jobParamList(property: readonly unknown[]): JobParamDefinition[] {
    const parsed = jobParamsResponseSchema.safeParse({ property });
    if (!parsed.success) {
        return [];
    }
    const definitionList: JobParamDefinition[] = [];
    for (const entry of parsed.data.property ?? []) {
        for (const definition of entry.parameterDefinitions ?? []) {
            const item: JobParamDefinition = { name: definition.name, type: definition.type };
            const raw = definition.defaultParameterValue?.value;
            if (typeof raw === "string") {
                item.default = raw;
            } else if (typeof raw === "number" || typeof raw === "boolean") {
                item.default = String(raw);
            }
            if (definition.choices !== undefined) {
                item.choices = definition.choices;
            }
            definitionList.push(item);
        }
    }
    return definitionList;
}

export function buildCauseList(actions: readonly unknown[]): BuildCause[] {
    const causeList: BuildCause[] = [];
    for (const action of actions) {
        const parsed = causeActionSchema.safeParse(action);
        if (!parsed.success) {
            continue;
        }
        for (const cause of parsed.data.causes) {
            const entry: BuildCause = {};
            if (typeof cause.userName === "string") {
                entry.userName = cause.userName;
            }
            if (typeof cause.shortDescription === "string") {
                entry.shortDescription = cause.shortDescription;
            }
            if (entry.userName !== undefined || entry.shortDescription !== undefined) {
                causeList.push(entry);
            }
        }
    }
    return causeList;
}

export function buildParameterList(actions: readonly unknown[]): BuildParameterValue[] {
    const parameterValueList: BuildParameterValue[] = [];
    for (const action of actions) {
        const parsed = parameterActionSchema.safeParse(action);
        if (!parsed.success) {
            continue;
        }
        for (const parameter of parsed.data.parameters) {
            if (typeof parameter.name !== "string") {
                continue;
            }
            parameterValueList.push({ name: parameter.name, value: String(parameter.value) });
        }
    }
    return parameterValueList;
}

export type JobListResponse = z.infer<typeof jobListResponseSchema>;
export type JobParamsResponse = z.infer<typeof jobParamsResponseSchema>;
export type BuildListResponse = z.infer<typeof buildListResponseSchema>;
export type JobDetailResponse = z.infer<typeof jobDetailResponseSchema>;
export type BuildDetailResponse = z.infer<typeof buildDetailResponseSchema>;
export type WhoAmIResponse = z.infer<typeof whoAmIResponseSchema>;
