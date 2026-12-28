<script lang="ts" module>
    /** One answer the user can pick. */
    export interface Choice {
        readonly label: string;
        readonly answer: string;
        readonly variant: "primary" | "secondary" | "destructive";
    }

    /** What the dialog asks. Cancel is always offered. */
    export interface Question {
        readonly title: string;
        /** What happens next. Leave it out when the title says it all. */
        readonly text?: string;
        /** Left to right, the main one last. */
        readonly choices: readonly Choice[];
        /** Receives null when the user cancels. */
        readonly onAnswer: (answer: string | null) => void;
    }
</script>

<script lang="ts">
    import { AlertDialog } from "bits-ui";
    import Button from "./Button.svelte";

    interface Props {
        /** Null keeps the dialog closed. */
        question: Question | null;
    }

    let { question }: Props = $props();

    function cancelOnClose(isOpen: boolean): void {
        if (!isOpen) {
            question?.onAnswer(null); // Escape
        }
    }
</script>

<AlertDialog.Root open={question !== null} onOpenChange={cancelOnClose}>
    <AlertDialog.Portal>
        <AlertDialog.Overlay class="top-title-bar fixed inset-x-0 bottom-0 z-40 bg-black/30" />
        <!-- takes the focus itself, a stray Enter then picks nothing -->
        <AlertDialog.Content
            class="bg-popover text-popover-foreground fixed top-1/2 left-1/2 z-50 grid w-110 max-w-[calc(100vw-32px)] -translate-1/2 gap-3 rounded-lg border p-5 shadow-lg outline-none"
        >
            <AlertDialog.Title class="text-base font-semibold wrap-anywhere">{question?.title}</AlertDialog.Title>
            {#if question?.text}
                <AlertDialog.Description class="text-muted-foreground">{question.text}</AlertDialog.Description>
            {/if}
            <div class="mt-2 flex justify-end gap-2">
                <Button onclick={() => question?.onAnswer(null)}>Cancel</Button>
                {#each question?.choices as choice (choice.answer)}
                    <Button variant={choice.variant} onclick={() => question?.onAnswer(choice.answer)}>
                        {choice.label}
                    </Button>
                {/each}
            </div>
        </AlertDialog.Content>
    </AlertDialog.Portal>
</AlertDialog.Root>
