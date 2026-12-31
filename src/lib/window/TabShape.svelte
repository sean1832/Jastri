<script lang="ts">
    interface Props {
        /** Whether the tab lies in the corner of the box. The box draws its left side then. */
        isFirst: boolean;
    }

    let { isFirst }: Props = $props();
</script>

<!-- Outline of the shown tab. Its foot curves outward and opens the line below the bar, into the box of the file -->
<!-- the parts overlap, as a scaled screen shows a faint line where two edges only touch -->
<span
    class={["pointer-events-none absolute -top-px right-1 bottom-0 -z-1", isFirst ? "left-0" : "left-1"]}
    aria-hidden="true"
>
    <!-- foot. Shows outside the two curves, and covers the line -->
    <span class="bg-background absolute -inset-x-1.5 bottom-0 h-1.5"></span>
    <!-- behind the seam between foot and top -->
    <span class="bg-background absolute inset-x-0 top-2 bottom-0"></span>
    <!-- top and sides, down to where the curves start -->
    <span
        class={[
            "bg-background absolute inset-x-0 top-0 bottom-2 rounded-tr-lg border border-b-0",
            isFirst ? "border-l-0" : "rounded-tl-lg",
        ]}
    >
        {#if !isFirst}
            <span class="bg-frame absolute top-full right-full size-2 rounded-br-lg border-r border-b"></span>
        {/if}
        <span class="bg-frame absolute top-full left-full size-2 rounded-bl-lg border-b border-l"></span>
    </span>
</span>
