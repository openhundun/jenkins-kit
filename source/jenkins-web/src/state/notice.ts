import { createToaster } from "@ark-ui/solid/toast";

const slot = "notice";

export const noticeToaster = createToaster({
    duration: 4200,
    max: 1,
    offsets: { bottom: "1rem", left: "1rem", right: "1rem", top: "4.5rem" },
    placement: "top",
});

export function showNotice(message: string): void {
    noticeToaster.remove(slot);
    noticeToaster.create({ description: message, id: slot });
}
