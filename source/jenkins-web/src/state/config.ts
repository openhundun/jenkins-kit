import { batch, createMemo, createRoot, createSignal } from "solid-js";
import type { JenkinsClient } from "@/api/client";
import { createJenkinsClient } from "@/api/client";
import type { ConfigIssue, PanelConfig } from "@/lib/config";
import { ConfigUtil } from "@/lib/config";

const textKey = "jenkins-web.config.text";
const appliedKey = "jenkins-web.config.applied";
const emptyConfig: PanelConfig = ConfigUtil.schema.parse({});

function readConfigText(): string {
    try {
        return localStorage.getItem(textKey) ?? "";
    } catch {
        return "";
    }
}

function readAppliedFlag(): boolean {
    try {
        return localStorage.getItem(appliedKey) !== "0";
    } catch {
        return true;
    }
}

function saveConfigText(text: string): boolean {
    try {
        localStorage.setItem(textKey, text);
        localStorage.setItem(appliedKey, "1");
        return true;
    } catch {
        return false;
    }
}

function clearStoredConfig(): void {
    try {
        localStorage.removeItem(textKey);
        localStorage.setItem(appliedKey, "0");
    } catch {}
}

async function startupText(): Promise<string> {
    try {
        const response = await fetch("./config/config.json");
        if (!response.ok) {
            return "";
        }
        const text = await response.text();
        return ConfigUtil.load(text).ok ? text : "";
    } catch {
        return "";
    }
}

const initialText = readConfigText();
const initialAppliedFlag = readAppliedFlag();
const initialResult = initialText === "" ? null : ConfigUtil.load(initialText);
const initialConfig = initialResult !== null && initialResult.ok ? initialResult.config : null;
const initialApplied = initialConfig !== null && initialAppliedFlag;

let startupPending = initialText === "" && initialAppliedFlag;

const [configText, updateConfigText] = createSignal(initialText);
const [activeText, setActiveText] = createSignal(initialApplied ? initialText : "");
const [applied, setApplied] = createSignal(initialApplied);

export { applied, configText };

export function setConfigText(text: string): void {
    startupPending = false;
    updateConfigText(text);
}

let defaultCache: Promise<string> | undefined;

export function defaultText(): Promise<string> {
    defaultCache ??= startupText();
    return defaultCache;
}

export const config = createRoot(() =>
    createMemo<PanelConfig>(() => {
        if (!applied()) {
            return emptyConfig;
        }
        const result = ConfigUtil.load(activeText());
        if (!result.ok) {
            return emptyConfig;
        }
        return result.config;
    }),
);

export const client = createRoot(() => {
    const connection = createMemo<PanelConfig>(() => config(), emptyConfig, {
        equals: (previous, next) => previous.url === next.url && previous.proxyUrl === next.proxyUrl && previous.user === next.user && previous.key === next.key,
    });
    return createMemo<JenkinsClient | null>(() => {
        const current = connection();
        if (current.url.trim() === "") {
            return null;
        }
        return createJenkinsClient({
            baseUrl: current.url,
            proxyUrl: current.proxyUrl,
            token: current.key,
            user: current.user,
        });
    });
});

export function connectionKey(): string {
    const current = config();
    return `${current.url}\u0000${current.proxyUrl}\u0000${current.user}\u0000${current.key}`;
}

export function applyConfig(): boolean {
    startupPending = false;
    const text = configText();
    const result = ConfigUtil.load(text);
    if (!result.ok) {
        return false;
    }
    if (!saveConfigText(text)) {
        return false;
    }
    batch(() => {
        setActiveText(text);
        setApplied(true);
    });
    return true;
}

export function clearConfig(): void {
    clearStoredConfig();
    startupPending = false;
    batch(() => {
        updateConfigText("");
        setActiveText("");
        setApplied(false);
    });
}

export function validateConfig(text: string): ConfigIssue[] {
    return ConfigUtil.validateText(text);
}

if (startupPending) {
    void defaultText().then(text => {
        if (!startupPending) {
            return;
        }
        startupPending = false;
        if (text === "") {
            return;
        }
        batch(() => {
            updateConfigText(text);
            setActiveText(text);
            setApplied(true);
        });
    });
}
