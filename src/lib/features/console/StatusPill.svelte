<script lang="ts">
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { statusLabel, statusTone, tonePill } from '#lib/status.ts';

	type Props = { status: string; label?: string };
	let { status, label }: Props = $props();
</script>

<Badge variant="secondary" class="pill {tonePill(statusTone(status))}">
	{label ?? statusLabel(status)}
</Badge>
