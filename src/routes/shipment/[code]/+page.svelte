<script lang="ts">
	import type { PageProps } from './$types';
	import AppShell from '#lib/features/shell/AppShell.svelte';
	import ShipmentDetail from '#lib/features/console/ShipmentDetail.svelte';

	let { data }: PageProps = $props();
</script>

<AppShell
	title={`الشحنة ${data.detail.shipment.code}`}
	crumb="التشغيل · الشحنات"
	active="dispatch"
>
	<ShipmentDetail {data} />
</AppShell>
