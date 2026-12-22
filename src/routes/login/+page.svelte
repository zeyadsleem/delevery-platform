<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import { applyAction, type ActionResult, type SubmitFunction } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// snapshot of the server state at mount: the step is rebuilt from it on every load
	const challenge = untrack(() => data.challenge ?? null);
	let step = $state<'credentials' | 'otp'>(challenge ? 'otp' : 'credentials');
	let email = $state(challenge?.email ?? '');
	let password = $state('');
	let showPassword = $state(false);
	let next = $state(untrack(() => data.next ?? ''));
	let digits = $state(['', '', '', '', '', '']);
	let devCode = $state(challenge?.code ?? '');
	let expiresAt = $state(challenge?.expiresAt ?? 0);
	let error = $state('');
	let submitting = $state(false);
	let resending = $state(false);
	let nowMs = $state(Date.now());
	let codeInputs: (HTMLInputElement | null)[] = $state([null, null, null, null, null, null]);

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
				digits = devCode ? devCode.split('') : ['', '', '', '', '', ''];
				error = '';
				nowMs = Date.now();
				setTimeout(() => focusBox(0), 0);
			}
		} else if (result.type === 'failure') {
			const d = (result.data ?? {}) as Record<string, unknown>;
			error = asString(d.error) || 'تعذر إكمال الطلب.';
			if (d.step === 'credentials') step = 'credentials';
			if (typeof d.expiresAt === 'number') expiresAt = d.expiresAt;
		} else {
			await applyAction(result);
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
		return async ({ result }) => {
			submitting = false;
			await handleResult(result);
		};
	};

	const enhanceVerify: SubmitFunction = ({ cancel }) => {
		if (code.length !== 6) {
			error = 'أدخل رمز التحقق المكون من 6 أرقام.';
			cancel();
			return;
		}
		if (expired) {
			error = 'انتهت صلاحية الرمز. اطلب رمزا جديدا.';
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
				error = asString(d.error) || 'تعذر إرسال رمز جديد.';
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
	<title>تسجيل الدخول · وصل</title>
</svelte:head>

<div class="login">
	<div class="login-form">
		<div class="login-card">
			<div class="login-logo" aria-label="وصل Wasl">
				<img class="login-logo-mark" src="/icons/icon.svg" alt="" width="44" height="44" />
				<span class="login-logo-text"><b>وصل</b><small>Wasl</small></span>
			</div>
			<h1>تسجيل الدخول</h1>

			{#if error}
				<div class="banner danger" role="alert" style="margin-bottom:14px">
					{error}
				</div>
			{/if}

			{#if step === 'credentials'}
				<form method="POST" action="?/demo" style="margin-bottom:14px">
					<Button type="submit" variant="default" size="lg" class="w-full">
						جرّب المنصة بضغطة واحدة
					</Button>
				</form>
				<div style="text-align:center;color:var(--ink-500);font-size:13px;margin-bottom:14px">
					أو ادخل بحسابك
				</div>
				<form method="POST" action="?/credentials" use:enhance={enhanceCredentials}>
					<input type="hidden" name="next" value={next} />
					<div class="field">
						<Label for="login-email" class="mb-1.5">البريد الإلكتروني</Label>
						<div class="relative">
							<Input
								id="login-email"
								name="email"
								type="email"
								dir="ltr"
								autocomplete="username"
								required
								placeholder="name@wasl.delivery"
								class="pl-10"
								bind:value={email}
							/>
							<svg
								class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted-foreground"
								width="16"
								height="16"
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
						<Label for="login-password" class="mb-1.5">كلمة المرور</Label>
						<div class="relative">
							<Input
								id="login-password"
								name="password"
								type={showPassword ? 'text' : 'password'}
								autocomplete="current-password"
								required
								placeholder="••••••••••"
								class="pe-11"
								bind:value={password}
							/>
							<button
								type="button"
								class="absolute end-0 top-1/2 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
								aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
								aria-pressed={showPassword}
								onclick={() => (showPassword = !showPassword)}
							>
								<svg
									width="16"
									height="16"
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
							style="accent-color:var(--primary);width:18px;height:18px"
						/>
						<label for="remember" style="font-size:14px;color:var(--ink-600)"> تذكّرني </label>
					</div>
					<Button type="submit" disabled={submitting} variant="default" size="lg" class="w-full">
						{submitting ? 'قيد التحقق…' : 'دخول'}
					</Button>
				</form>
				<div style="display:flex;justify-content:space-between;margin-top:12px;font-size:13.5px">
					<a
						href="mailto:support@wasl.delivery?subject=استعادة%20كلمة%20المرور"
						class="linkbtn"
						style="color:var(--primary)"
					>
						نسيت كلمة المرور
					</a><a href="mailto:support@wasl.delivery" style="color:var(--ink-500)">تحتاج مساعدة؟</a>
				</div>
			{:else}
				<form method="POST" action="?/verify" use:enhance={enhanceVerify}>
					<input type="hidden" name="email" value={email} />
					<input type="hidden" name="next" value={next} />
					<input type="hidden" name="code" value={code} />
					<div class="field">
						<span class="lb">البريد الإلكتروني</span>
						<div class="input">
							<span class="ltr" dir="ltr" style="flex:1">{email}</span>
							<button
								type="button"
								class="linkbtn"
								style="color:var(--primary);font-size:13.5px"
								onclick={backToCredentials}
							>
								تغيير
							</button>
						</div>
					</div>
					<div class="field">
						<Label for="otp-0" class="mb-1.5">رمز التحقق</Label>
						<div class="otp-row" onpaste={onPaste}>
							{#each digits as digit, i (i)}
								<Input
									bind:ref={codeInputs[i]}
									id={i === 0 ? 'otp-0' : `otp-${i}`}
									style="width:44px;justify-content:center;text-align:center;font-variant-numeric:tabular-nums;padding:0"
									inputmode="numeric"
									maxlength={1}
									autocomplete={i === 0 ? 'one-time-code' : 'off'}
									aria-label={`الرقم ${i + 1} من رمز التحقق`}
									value={digit}
									oninput={(e: Event) => onDigitInput(i, e)}
									onkeydown={(e: KeyboardEvent) => onDigitKeydown(i, e)}
								/>
							{/each}
						</div>
					</div>
					<div class="hint" style="margin-bottom:14px">
						{#if expired}
							<span style="color:var(--danger, #b42318)">انتهت صلاحية الرمز.</span>
							اطلب رمزا جديدا.
						{:else}
							صالح {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} دقيقة.
						{/if}
						{#if devCode}
							<div style="margin-top:6px">
								رمز تجريبي:
								<b class="mono ltr" style="letter-spacing:2px">{devCode}</b>
							</div>
						{/if}
					</div>
					<Button
						type="submit"
						disabled={submitting || expired}
						variant="default"
						size="lg"
						class="w-full"
					>
						{submitting ? 'قيد التحقق…' : 'تأكيد الدخول'}
					</Button>
				</form>
				<form method="POST" action="?/resend" use:enhance={enhanceResend} style="margin-top:10px">
					<input type="hidden" name="email" value={email} />
					<input type="hidden" name="next" value={next} />
					<Button type="submit" disabled={resending} variant="outline" size="lg" class="w-full">
						{resending ? 'قيد الإرسال…' : 'إرسال رمز جديد'}
					</Button>
				</form>
			{/if}
		</div>
	</div>
	<div class="login-art" aria-hidden="true">
		<svg
			class="login-map"
			viewBox="0 0 800 560"
			preserveAspectRatio="xMidYMid slice"
			aria-hidden="true"
		>
			<defs>
				<radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
					<stop offset="0%" stop-color="#df9a2e" stop-opacity=".35" />
					<stop offset="100%" stop-color="#df9a2e" stop-opacity="0" />
				</radialGradient>
			</defs>
			<!-- city blocks -->
			<g fill="rgba(255,255,255,.045)">
				<rect x="40" y="40" width="150" height="100" rx="10" /><rect
					x="230"
					y="30"
					width="120"
					height="80"
					rx="10"
				/>
				<rect x="560" y="50" width="180" height="110" rx="10" /><rect
					x="60"
					y="330"
					width="170"
					height="120"
					rx="10"
				/>
				<rect x="590" y="350" width="160" height="130" rx="10" /><rect
					x="300"
					y="420"
					width="190"
					height="100"
					rx="10"
				/>
				<rect x="420" y="180" width="110" height="80" rx="10" /><rect
					x="90"
					y="190"
					width="110"
					height="80"
					rx="10"
				/>
			</g>
			<!-- streets -->
			<g stroke="rgba(255,255,255,.13)" stroke-width="14" stroke-linecap="round">
				<path d="M-20 170 H820" /><path d="M-20 300 H820" /><path d="M-20 470 H820" />
				<path d="M210 -20 V580" /><path d="M400 -20 V580" /><path d="M560 -20 V580" />
				<path d="M-20 60 C240 120 520 20 820 110" fill="none" />
				<path d="M120 580 C260 380 560 420 700 -20" fill="none" />
			</g>
			<g stroke="rgba(255,255,255,.28)" stroke-width="2" stroke-dasharray="10 12">
				<path d="M-20 170 H820" /><path d="M-20 300 H820" /><path d="M400 -20 V580" />
			</g>
			<!-- routes -->
			<path
				class="route route-gold"
				d="M400 300 C320 260 300 210 215 175 C170 155 160 160 155 140"
			/>
			<path
				class="route route-blue"
				d="M400 300 C480 270 540 300 640 250 C680 225 665 185 650 145"
			/>
			<path
				class="route route-green"
				d="M400 300 C430 370 380 430 300 462 C245 482 205 468 178 442"
			/>
			<path class="route route-rose" d="M400 300 C495 338 575 385 638 418" />
			<circle cx="400" cy="300" r="90" fill="url(#hubGlow)" />
			<!-- pins -->
			<g class="pin">
				<circle cx="155" cy="128" r="17" fill="#df9a2e" /><circle
					cx="155"
					cy="128"
					r="7"
					fill="#12100c"
				/>
			</g>
			<g class="pin">
				<circle cx="648" cy="132" r="17" fill="#5b9bd5" /><circle
					cx="648"
					cy="132"
					r="7"
					fill="#0b0c0d"
				/>
			</g>
			<g class="pin">
				<circle cx="172" cy="435" r="17" fill="#74c095" /><circle
					cx="172"
					cy="435"
					r="7"
					fill="#0b0c0d"
				/>
			</g>
			<g class="pin">
				<circle cx="645" cy="422" r="17" fill="#c678a8" /><circle
					cx="645"
					cy="422"
					r="7"
					fill="#0b0c0d"
				/>
			</g>
			<!-- hub -->
			<circle cx="400" cy="300" r="30" fill="#df9a2e" />
			<circle cx="400" cy="300" r="30" fill="none" stroke="rgba(223,154,46,.5)" stroke-width="10" />
			<path d="M386 300h28M400 286v28" stroke="#12100c" stroke-width="6" stroke-linecap="round" />
			<!-- couriers -->
			<g fill="#e8e6e1">
				<circle cx="300" cy="215" r="8" /><circle cx="555" cy="282" r="8" /><circle
					cx="415"
					cy="392"
					r="8"
				/>
			</g>
		</svg>
		<div class="login-areas">
			<span>القاهرة</span><span>الجيزة</span><span>الدلتا</span><span>الإسكندرية</span>
		</div>
	</div>
</div>
