<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { applyAction, type ActionResult, type SubmitFunction } from '$app/forms';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// snapshot of the server state at mount: the step is rebuilt from it on every load
	const challenge = untrack(() => data.challenge ?? null);
	let step = $state<'credentials' | 'otp'>(challenge ? 'otp' : 'credentials');
	let email = $state(challenge?.email ?? '');
	let password = $state('');
	let showPassword = $state(false);
	let next = $state(page.url.searchParams.get('next') ?? '');
	let digits = $state(['', '', '', '', '', '']);
	let devCode = $state(challenge?.code ?? '');
	let expiresAt = $state(challenge?.expiresAt ?? 0);
	let error = $state('');
	let submitting = $state(false);
	let resending = $state(false);
	let nowMs = $state(Date.now());
	let codeInputs: HTMLInputElement[] = $state([]);

	const code = $derived(digits.join(''));
	const remaining = $derived(
		step === 'otp' && expiresAt > 0 ? Math.max(0, Math.ceil((expiresAt - nowMs) / 1000)) : 0
	);
	const expired = $derived(step === 'otp' && expiresAt > 0 && remaining <= 0);

	$effect(() => {
		const timer = setInterval(() => (nowMs = Date.now()), 500);
		return () => clearInterval(timer);
	});

	function focusBox(index: number) {
		codeInputs[index]?.focus();
		codeInputs[index]?.select();
	}

	function onDigitInput(index: number, event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const digit = input.value.replace(/\D/g, '').slice(-1);
		digits[index] = digit;
		if (digit && index < 5) focusBox(index + 1);
	}

	function onDigitKeydown(index: number, event: KeyboardEvent) {
		if (event.key === 'Backspace' && !digits[index] && index > 0) {
			digits[index - 1] = '';
			focusBox(index - 1);
		}
		if (event.key === 'ArrowLeft' && index > 0) focusBox(index - 1);
		if (event.key === 'ArrowRight' && index < 5) focusBox(index + 1);
	}

	function onPaste(event: ClipboardEvent) {
		const text = event.clipboardData?.getData('text') ?? '';
		const clean = text.replace(/\D/g, '').slice(0, 6);
		if (!clean) return;
		event.preventDefault();
		digits = Array.from({ length: 6 }, (_, i) => clean[i] ?? '');
		focusBox(Math.min(clean.length, 5));
	}

	// A plain (not-yet-hydrated) POST returns the action result as `form`; honour it so the
	// code step survives the round trip instead of falling back to the credentials form.
	$effect(() => {
		if (step === 'otp' && !password) {
			try {
				password = sessionStorage.getItem('login:password') ?? '';
			} catch {
				password = '';
			}
		}
		const d = form as Record<string, unknown> | null | undefined;
		if (d && typeof d.error === 'string' && d.error) error = d.error;
		if (d && d.step === 'otp' && step !== 'otp') {
			step = 'otp';
			email = asString(d.email) || email;
			devCode = asString(d.devCode);
			expiresAt = typeof d.expiresAt === 'number' ? d.expiresAt : 0;
			next = asString(d.next) || next;
			nowMs = Date.now();
		}
	});

	function asString(value: unknown): string {
		return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
	}

	async function handleResult(result: ActionResult) {
		if (result.type === 'success') {
			const d = result.data as Record<string, unknown>;
			if (d.step === 'otp') {
				step = 'otp';
				email = asString(d.email) || email;
				devCode = asString(d.devCode);
				expiresAt = typeof d.expiresAt === 'number' ? d.expiresAt : 0;
				next = asString(d.next) || next;
				digits = ['', '', '', '', '', ''];
				error = '';
				nowMs = Date.now();
				setTimeout(() => focusBox(0), 0);
			}
		} else if (result.type === 'failure') {
			const d = (result.data ?? {}) as Record<string, unknown>;
			error = asString(d.error) || 'تعذّر إكمال الطلب.';
			if (d.step === 'credentials') step = 'credentials';
			if (typeof d.expiresAt === 'number') expiresAt = d.expiresAt;
		} else {
			await applyAction(result);
		}
	}

	function rememberPassword(): void {
		try {
			sessionStorage.setItem('login:password', password);
		} catch {
			/* private mode: the code step will ask for the password again */
		}
	}

	const enhanceCredentials: SubmitFunction = ({ cancel }) => {
		if (!email.trim() || !password) {
			error = 'أدخل البريد الإلكتروني وكلمة المرور.';
			cancel();
			return;
		}
		submitting = true;
		error = '';
		rememberPassword();
		return async ({ result }) => {
			submitting = false;
			await handleResult(result);
		};
	};

	const enhanceVerify: SubmitFunction = ({ cancel }) => {
		if (code.length !== 6) {
			error = 'أدخل رمز التحقق المكوّن من 6 أرقام.';
			cancel();
			return;
		}
		if (expired) {
			error = 'انتهت صلاحية الرمز. اطلب رمزاً جديداً.';
			cancel();
			return;
		}
		submitting = true;
		error = '';
		return async ({ result }) => {
			submitting = false;
			await handleResult(result);
		};
	};

	const enhanceResend: SubmitFunction = () => {
		resending = true;
		error = '';
		return async ({ result }) => {
			resending = false;
			if (result.type === 'failure') {
				const d = (result.data ?? {}) as Record<string, unknown>;
				error = asString(d.error) || 'تعذّر إرسال رمز جديد.';
				if (d.step === 'credentials') step = 'credentials';
				return;
			}
			if (result.type === 'success') {
				const d = result.data as Record<string, unknown>;
				devCode = asString(d.devCode);
				expiresAt = typeof d.expiresAt === 'number' ? d.expiresAt : 0;
				digits = ['', '', '', '', '', ''];
				nowMs = Date.now();
				setTimeout(() => focusBox(0), 0);
				return;
			}
			await applyAction(result);
		};
	};

	function backToCredentials() {
		step = 'credentials';
		error = '';
		devCode = '';
		digits = ['', '', '', '', '', ''];
	}
</script>

<svelte:head>
	<title>تسجيل الدخول · شركة النور للتوصيل</title>
</svelte:head>

<div class="login">
	<div class="login-form">
		<div style="max-width:330px;width:100%;margin:0 auto">
			<div style="font-size:12px;color:var(--ink-500);margin-bottom:6px">شركة النور للتوصيل</div>
			<h1 style="font-size:24px;font-weight:600;letter-spacing:-.01em">تسجيل الدخول</h1>
			<p style="font-size:12.5px;color:var(--ink-500);margin-top:5px;margin-bottom:22px">
				استخدم حساب العمل. الدخول مسجل في سجل العمليات.
			</p>

			{#if error}
				<div class="banner danger" role="alert" style="margin-bottom:14px">
					{error}
				</div>
			{/if}

			{#if step === 'credentials'}
				<form method="POST" action="?/credentials" use:enhance={enhanceCredentials}>
					<input type="hidden" name="next" value={next} />
					<div class="field">
						<label class="lb" for="login-email">البريد الإلكتروني</label>
						<div class="input focus">
							<input
								id="login-email"
								name="email"
								type="email"
								dir="ltr"
								autocomplete="username"
								required
								placeholder="name@alnour.iq"
								bind:value={email}
							/>
							<svg
								width="14"
								height="14"
								viewBox="0 0 16 16"
								fill="none"
								stroke="currentColor"
								stroke-width="1.5"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M8 7.6a2.6 2.6 0 100-5.2 2.6 2.6 0 000 5.2zM2.8 13.6a5.2 5.2 0 0110.4 0" />
							</svg>
						</div>
					</div>
					<div class="field">
						<label class="lb" for="login-password">كلمة المرور</label>
						<div class="input">
							<input
								id="login-password"
								name="password"
								type={showPassword ? 'text' : 'password'}
								dir="ltr"
								autocomplete="current-password"
								required
								placeholder="••••••••••"
								bind:value={password}
							/>
							<button
								type="button"
								class="linkbtn trail"
								aria-label="إظهار كلمة المرور"
								onclick={() => (showPassword = !showPassword)}
							>
								<svg
									width="14"
									height="14"
									viewBox="0 0 16 16"
									fill="none"
									stroke="currentColor"
									stroke-width="1.5"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path
										d="M1.8 8S4.2 3.8 8 3.8 14.2 8 14.2 8 11.8 12.2 8 12.2 1.8 8 1.8 8zM8 9.8a1.8 1.8 0 100-3.6 1.8 1.8 0 000 3.6z"
									/>
								</svg>
							</button>
						</div>
					</div>
					<div style="display:flex;align-items:center;gap:7px;margin-bottom:16px">
						<input
							type="checkbox"
							id="remember"
							name="remember"
							checked
							style="accent-color:var(--primary)"
						/>
						<label for="remember" style="font-size:12px;color:var(--ink-600)">
							أبقني مسجلا على هذا الجهاز
						</label>
					</div>
					<button class="btn pri lg block" type="submit" disabled={submitting}>
						{submitting ? 'جارٍ التحقق…' : 'دخول'}
					</button>
				</form>
				<div style="display:flex;justify-content:space-between;margin-top:12px;font-size:11.5px">
					<a
						href="mailto:support@alnour.iq?subject=استعادة%20كلمة%20المرور"
						class="linkbtn"
						style="color:var(--primary)"
					>
						نسيت كلمة المرور
					</a><a href="mailto:support@alnour.iq" style="color:var(--ink-500)">تحتاج مساعدة؟</a>
				</div>
			{:else}
				<form method="POST" action="?/verify" use:enhance={enhanceVerify}>
					<input type="hidden" name="email" value={email} />
					<input type="hidden" name="password" value={password} />
					<input type="hidden" name="next" value={next} />
					<input type="hidden" name="code" value={code} />
					<div class="field">
						<span class="lb">البريد الإلكتروني</span>
						<div class="input">
							<span class="ltr" dir="ltr" style="flex:1">{email}</span>
							<button
								type="button"
								class="linkbtn"
								style="color:var(--primary);font-size:11px"
								onclick={backToCredentials}
							>
								تغيير
							</button>
						</div>
					</div>
					<div class="field">
						<label class="lb" for="otp-0">رمز التحقق</label>
						<div style="display:flex;gap:7px" onpaste={onPaste}>
							{#each digits as digit, i (i)}
								<input
									bind:this={codeInputs[i]}
									id={i === 0 ? 'otp-0' : `otp-${i}`}
									class="input"
									style="width:44px;justify-content:center;text-align:center;font-variant-numeric:tabular-nums;padding:0"
									inputmode="numeric"
									maxlength="1"
									autocomplete={i === 0 ? 'one-time-code' : 'off'}
									aria-label={`الرقم ${i + 1} من رمز التحقق`}
									value={digit}
									oninput={(e) => onDigitInput(i, e)}
									onkeydown={(e) => onDigitKeydown(i, e)}
								/>
							{/each}
						</div>
					</div>
					<div class="hint" style="margin-bottom:14px">
						{#if expired}
							<span style="color:var(--danger, #b42318)">انتهت صلاحية الرمز.</span>
							اطلب رمزاً جديداً.
						{:else}
							الرمز يصل على تطبيق المصادقة. صالح {remaining} ثانية.
						{/if}
						{#if devCode}
							<div style="margin-top:6px">
								رمز تجريبي محلي (بدل تطبيق المصادقة):
								<b class="mono ltr" style="letter-spacing:2px">{devCode}</b>
							</div>
						{/if}
					</div>
					<button class="btn pri lg block" type="submit" disabled={submitting || expired}>
						{submitting ? 'جارٍ التحقق…' : 'تأكيد الدخول'}
					</button>
				</form>
				<form method="POST" action="?/resend" use:enhance={enhanceResend} style="margin-top:10px">
					<input type="hidden" name="email" value={email} />
					<input type="hidden" name="next" value={next} />
					<button class="btn lg block" type="submit" disabled={resending}>
						{resending ? 'جارٍ الإرسال…' : 'إرسال رمز جديد'}
					</button>
				</form>
			{/if}

			<div
				style="margin-top:26px;padding-top:14px;border-top:1px solid var(--line);font-size:10.5px;color:var(--ink-400);line-height:1.7"
			>
				الدخول من جهاز غير معروف يحتاج تأكيد من مسؤول التشغيل. ثلاث محاولات فاشلة تقفل الحساب 15
				دقيقة.
			</div>
		</div>
	</div>
	<div class="login-art">
		<svg class="pat" width="100%" height="100%" aria-hidden="true">
			<defs>
				<pattern id="nour" width="64" height="64" patternUnits="userSpaceOnUse">
					<path
						d="M32 6L58 32L32 58L6 32Z"
						fill="none"
						stroke="rgba(255,255,255,.10)"
						stroke-width="1"
					/><path
						d="M32 18L46 32L32 46L18 32Z"
						fill="none"
						stroke="rgba(255,255,255,.06)"
						stroke-width="1"
					/>
				</pattern>
			</defs><rect width="100%" height="100%" fill="url(#nour)" />
		</svg>
		<div style="position:relative;display:flex;align-items:center;gap:11px">
			<div class="mark" style="background:#fff;color:var(--primary)">ن</div>
			<div>
				<div style="font-size:15px;font-weight:600">شركة النور للتوصيل</div>
				<div style="font-size:11.5px;color:rgba(255,255,255,.6)">شبكة توصيل · 5 فروع · بغداد</div>
			</div>
		</div>
		<div style="position:relative">
			<div style="font-size:30px;font-weight:600;line-height:1.4;max-width:19ch">
				كل شحنة على الخريطة، وكل دينار في قيد.
			</div>
			<div
				style="font-size:13px;color:rgba(255,255,255,.66);margin-top:10px;max-width:34ch;line-height:1.7"
			>
				لوحة واحدة للتوزيع والتحصيل والتسويات. الأرقام تأتي من الدفتر مباشرة.
			</div>
			<div style="display:flex;gap:26px;margin-top:26px">
				<div>
					<div style="font-size:22px;font-weight:600;font-variant-numeric:tabular-nums">
						{data.stats.todayShipments}
					</div>
					<div style="font-size:11px;color:rgba(255,255,255,.55)">شحنة اليوم</div>
				</div>
				<div>
					<div style="font-size:22px;font-weight:600;font-variant-numeric:tabular-nums">
						{data.stats.deliveryRate}%
					</div>
					<div style="font-size:11px;color:rgba(255,255,255,.55)">معدل التسليم</div>
				</div>
				<div>
					<div style="font-size:22px;font-weight:600;font-variant-numeric:tabular-nums">
						{data.stats.onRoute}
					</div>
					<div style="font-size:11px;color:rgba(255,255,255,.55)">مناديب على الطريق</div>
				</div>
			</div>
		</div>
		<div style="position:relative;font-size:11px;color:rgba(255,255,255,.42)">
			الإصدار 2.4 · بيئة التشغيل · بغداد (UTC+3)
		</div>
	</div>
</div>
