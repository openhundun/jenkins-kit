import { ToastCloseTrigger, ToastDescription, Toaster, ToastRoot } from "@ark-ui/solid/toast";
import { X } from "lucide-solid";
import type { JSX } from "solid-js";
import { noticeToaster } from "@/state/notice";

export function NoticeHost(): JSX.Element {
    return (
        <Toaster label="通知" toaster={noticeToaster}>
            {toast => (
                <ToastRoot class="pointer-events-auto flex h-[var(--height,auto)] w-[min(420px,calc(100vw-32px))] items-start gap-3 rounded-lg bg-(--n900) px-3 py-2.5 text-[length:var(--fs-body)] leading-[18px] text-white shadow-[0_8px_24px_rgb(0_0_0/0.16)] [translate:var(--x)_var(--y)] [opacity:var(--opacity)] [scale:var(--scale,1)] transition-opacity duration-150 ease-(--ease) motion-reduce:duration-[0.01ms]">
                    <ToastDescription class="min-w-0 [flex:1] [overflow-wrap:anywhere]">{toast().description}</ToastDescription>
                    <ToastCloseTrigger aria-label="关闭通知" class="shrink-0 cursor-pointer rounded-sm border-0 bg-transparent px-[3px] py-0 leading-[18px] text-inherit hover:bg-white/15">
                        <X aria-hidden="true" size={14} />
                    </ToastCloseTrigger>
                </ToastRoot>
            )}
        </Toaster>
    );
}
