export type JenkinsErrorKind = "auth" | "forbidden" | "network" | "http" | "parse" | "timeout";

export type JenkinsError = Error & {
    kind: JenkinsErrorKind;
    status?: number;
};

type JenkinsErrorOptions = {
    status?: number;
    cause?: unknown;
};

export function createJenkinsError(kind: JenkinsErrorKind, message: string, options: JenkinsErrorOptions = {}): JenkinsError {
    const error = new Error(message, { cause: options.cause }) as JenkinsError;
    error.name = "JenkinsError";
    error.kind = kind;
    error.status = options.status;
    return error;
}

export function isJenkinsError(error: unknown): error is JenkinsError {
    return error instanceof Error && error.name === "JenkinsError" && "kind" in error;
}

export function jenkinsErrorText(error: unknown): string {
    if (!isJenkinsError(error)) {
        return error instanceof Error ? error.message : String(error);
    }
    switch (error.kind) {
        case "auth":
            if (error.status === 500) {
                return "用户名或 API token 不对（Jenkins whoAmI 对无效凭据返回 500）";
            }
            return "认证失败：用户名或 API token 不对";
        case "forbidden":
            return "认证失败（HTTP 403）：匿名访问被拒绝，请在配置中填写用户名与 API token";
        case "network":
            return "无法到达 Jenkins：网络错误、地址不可达，或被浏览器拦截（CORS / 混合内容）";
        case "timeout":
            return "请求超时：Jenkins 没有在预期时间内响应（构建历史很长的作业读取更慢，请稍后重试）";
        case "http":
            if (error.status === 404) {
                return "接口不存在（HTTP 404）：请检查 Jenkins 地址前缀，例如 /jenkins/";
            }
            return `Jenkins 返回 HTTP ${error.status ?? "未知状态"}`;
        case "parse":
            return "响应不是有效的 JSON 或结构不符：可能被登录页或网关改写";
    }
}
