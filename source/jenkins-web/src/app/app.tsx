import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { createHashHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from "@tanstack/solid-router";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { isJenkinsError } from "@/api/errors";
import { NoticeHost } from "@/component/notice-host";
import { Topbar } from "@/component/topbar";
import DashboardPage from "@/page/dashboard";
import SettingPage from "@/page/setting";

const hashHistory = createHashHistory();

function RootLayout(): JSX.Element {
    return (
        <div class="flex h-screen flex-col">
            <Topbar />
            <main class="min-h-0 [flex:1] overflow-auto p-6 max-[639px]:p-4" id="view">
                <Outlet />
            </main>
            <NoticeHost />
        </div>
    );
}

const rootRoute = createRootRoute({ component: RootLayout });

const dashboardRoute = createRoute({
    component: DashboardPage,
    getParentRoute: () => rootRoute,
    path: "/",
});

const settingsRoute = createRoute({
    component: SettingPage,
    getParentRoute: () => rootRoute,
    path: "/settings",
});

const routeTree = rootRoute.addChildren([dashboardRoute, settingsRoute]);
const router = createRouter({ history: hashHistory, routeTree });

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            refetchOnWindowFocus: false,

            retry: (failureCount, error) => {
                if (isJenkinsError(error) && (error.kind === "network" || error.kind === "timeout")) {
                    return failureCount < 1;
                }
                return false;
            },
        },
    },
});

export function mount(target: HTMLElement): void {
    render(
        () => (
            <QueryClientProvider client={queryClient}>
                <RouterProvider router={router} />
            </QueryClientProvider>
        ),
        target,
    );
}
