<script lang="ts">
	import { statusLabel, statusTone, tonePill } from '#lib/status.ts';

	type Props = { status: string; label?: string };
	let { status, label }: Props = $props();
</script>

<span class="pill {tonePill(statusTone(status))}">{label ?? statusLabel(status)}</span>
