import PackageIcon from '@lucide/svelte/icons/package';
import TruckIcon from '@lucide/svelte/icons/truck';
import MapIcon from '@lucide/svelte/icons/map';
import RouteIcon from '@lucide/svelte/icons/route';
import BuildingIcon from '@lucide/svelte/icons/building-2';
import LandmarkIcon from '@lucide/svelte/icons/landmark';
import ReceiptIcon from '@lucide/svelte/icons/receipt-text';
import TagsIcon from '@lucide/svelte/icons/tags';
import ChartIcon from '@lucide/svelte/icons/chart-column';
import StoreIcon from '@lucide/svelte/icons/store';
import BellIcon from '@lucide/svelte/icons/bell';
import ScrollIcon from '@lucide/svelte/icons/scroll-text';
import KeyIcon from '@lucide/svelte/icons/key-round';
import WebhookIcon from '@lucide/svelte/icons/webhook';

// Single source of truth for modules. The launcher page renders this;
// the shell itself carries no duplicated navigation list.
export const APP_GROUPS = [
	{
		label: 'التشغيل',
		items: [
			{
				key: 'shipments',
				label: 'الشحنات',
				desc: 'قائمة وكانبان وبحث',
				href: '/admin/shipments',
				icon: PackageIcon
			},
			{
				key: 'dispatch',
				label: 'التوزيع',
				desc: 'إسناد المناديب',
				href: '/admin/dispatch',
				icon: TruckIcon
			},
			{
				key: 'live-map',
				label: 'الخريطة',
				desc: 'الحركة المباشرة',
				href: '/admin/live',
				icon: MapIcon
			},
			{
				key: 'linehaul',
				label: 'النقل بين الفروع',
				desc: 'بيانات المغادرة والوصول',
				href: '/admin/linehaul',
				icon: RouteIcon
			},
			{
				key: 'branch',
				label: 'الفروع',
				desc: 'الاستلام والتحويل',
				href: '/admin/branch',
				icon: BuildingIcon
			}
		]
	},
	{
		label: 'الفلوس',
		items: [
			{
				key: 'money',
				label: 'الخزينة',
				desc: 'القيود والعهدة',
				href: '/admin/money',
				icon: LandmarkIcon
			},
			{
				key: 'settlements',
				label: 'التسويات',
				desc: 'مستحقات التجار',
				href: '/admin/settlements',
				icon: ReceiptIcon
			},
			{
				key: 'tariffs',
				label: 'الأسعار',
				desc: 'تعريفة الشحن',
				href: '/admin/tariffs',
				icon: TagsIcon
			},
			{
				key: 'reports',
				label: 'التقارير',
				desc: 'الأداء والفترات',
				href: '/admin/reports',
				icon: ChartIcon
			}
		]
	},
	{
		label: 'النظام',
		items: [
			{
				key: 'merchant',
				label: 'التجار',
				desc: 'بوابة التجار',
				href: '/merchant',
				icon: StoreIcon
			},
			{
				key: 'notifications',
				label: 'التنبيهات',
				desc: 'رسائل العملاء',
				href: '/admin/notifications',
				icon: BellIcon
			},
			{
				key: 'audit',
				label: 'سجل العمليات',
				desc: 'من عمل إيه وإمتى',
				href: '/admin/audit',
				icon: ScrollIcon
			},
			{
				key: 'api-keys',
				label: 'مفاتيح API',
				desc: 'ربط الأنظمة',
				href: '/admin/api-keys',
				icon: KeyIcon
			},
			{
				key: 'webhooks',
				label: 'الويب هوك',
				desc: 'إشعارات الأنظمة',
				href: '/admin/webhooks',
				icon: WebhookIcon
			}
		]
	}
] as const;
