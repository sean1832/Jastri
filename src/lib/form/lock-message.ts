import { toast } from "svelte-sonner";

/** Tell the user that the lock stopped a change. A held key shows it once. */
export function showLockMessage(): void {
    toast("The structure is locked.", { id: "lock" });
}
