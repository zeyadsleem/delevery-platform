/** Delivery fee quote calculator: base fee + weight surcharge + COD fee (basis points). */

export type RateCardInput = {
	baseFee: number;
	codFeeBps: number;
	returnFee: number;
	weightIncludedG: number;
	extraKgFee: number;
};

export type QuoteInput = {
	rate: RateCardInput;
	codAmount: number;
	weightGrams: number;
};

export type QuoteLine = {
	key: string;
	label: string;
	amount: number;
};

export type Quote = {
	codAmount: number;
	weightGrams: number;
	baseFee: number;
	weightFee: number;
	codFee: number;
	returnFee: number;
	extraKg: number;
	totalFee: number;
	lines: QuoteLine[];
};

export function calculateQuote({ rate, codAmount, weightGrams }: QuoteInput): Quote {
	const cod = Math.max(0, Math.round(codAmount));
	const grams = Math.max(0, Math.round(weightGrams));
	const extraKg = Math.max(0, Math.ceil((grams - rate.weightIncludedG) / 1000));
	const weightFee = extraKg * rate.extraKgFee;
	const codFee = Math.round((cod * rate.codFeeBps) / 10000);
	const totalFee = rate.baseFee + weightFee + codFee;
	const lines: QuoteLine[] = [
		{ key: 'base', label: 'أجرة التوصيل الأساسية', amount: rate.baseFee }
	];
	if (extraKg > 0) {
		lines.push({
			key: 'weight',
			label: `وزن إضافي ${extraKg} كجم`,
			amount: weightFee
		});
	}
	if (codFee > 0) {
		lines.push({
			key: 'cod',
			label: `عمولة تحصيل COD (${(rate.codFeeBps / 100).toFixed(2)}%)`,
			amount: codFee
		});
	}
	return {
		codAmount: cod,
		weightGrams: grams,
		baseFee: rate.baseFee,
		weightFee,
		codFee,
		returnFee: rate.returnFee,
		extraKg,
		totalFee,
		lines
	};
}
