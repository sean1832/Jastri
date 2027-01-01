<script lang="ts">
    interface Props {
        /** Id of the object or list. */
        containerId: number;
        text: string;
    }

    let { containerId, text }: Props = $props();
</script>

<!-- in place of the Add button and of the rows -->
<div
    id={`add-${containerId}`}
    class="text-muted-foreground focus:bg-muted -mr-7.75 -ml-3.5 flex min-h-8 items-center rounded-sm px-3.5 outline-none"
    tabindex="-1"
    data-stop
    data-container={containerId}
>
    {text}
</div>
