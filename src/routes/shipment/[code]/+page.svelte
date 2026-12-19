<script lang="ts">
	import type { PageProps } from './$types';
	import AppShell from '#lib/components/AppShell.svelte';
	import ShipmentDetail from '#lib/components/console/ShipmentDetail.svelte';

	let { data }: PageProps = $props();
</script>

<AppShell
	title={`الشحنة ${data.detail.shipment.code}`}
	crumb="التشغيل · الشحنات"
	active="dispatch"
>
	<ShipmentDetail {data} />
</AppShell>
