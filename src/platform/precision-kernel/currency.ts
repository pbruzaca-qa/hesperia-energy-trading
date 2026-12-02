export const SUPPORTED_CURRENCIES = {
  USD: { code: "USD", name: "US Dollar", minorDecimals: 2 },
  EUR: { code: "EUR", name: "Euro", minorDecimals: 2 },
  GBP: { code: "GBP", name: "Pound Sterling", minorDecimals: 2 },
  BRL: { code: "BRL", name: "Brazilian Real", minorDecimals: 2 },
  JPY: { code: "JPY", name: "Japanese Yen", minorDecimals: 0 },
} as const;

export type CurrencyCode = keyof typeof SUPPORTED_CURRENCIES;
export type RoundingMode = "HALF_UP" | "HALF_EVEN";

export function isSupportedCurrency(code: string): code is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, code);
}

export function assertCurrencyCode(code: string): CurrencyCode {
  if (!isSupportedCurrency(code)) {
    throw new Error(`Unsupported ISO 4217 currency code: ${code}`);
  }
  return code;
}

export function assertSafeMinorAmount(amountMinor: number): number {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new Error(
      `Monetary amount must be a safe integer in minor currency units. Received: ${amountMinor}`
    );
  }
  return amountMinor;
}

function roundScaledDivision(
  numerator: bigint,
  denominator: bigint,
  roundingMode: RoundingMode
): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive.");
  }

  const isNegative = numerator < 0n;
  const absNum = isNegative ? -numerator : numerator;
  const quotient = absNum / denominator;
  const remainder = absNum % denominator;
  const twiceRemainder = remainder * 2n;

  let roundUp = false;
  if (twiceRemainder > denominator) {
    roundUp = true;
  } else if (twiceRemainder === denominator) {
    if (roundingMode === "HALF_UP") {
      roundUp = true;
    } else {
      roundUp = quotient % 2n !== 0n;
    }
  }

  const roundedAbs = roundUp ? quotient + 1n : quotient;
  return isNegative ? -roundedAbs : roundedAbs;
}

function parseExactDecimal(rawValue: string): {
  negative: boolean;
  digits: bigint;
  scale: number;
} {
  const trimmed = rawValue.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid decimal numeric string: "${rawValue}"`);
  }

  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const parts = unsigned.split(".");
  const wholePart = parts[0] ?? "0";
  const fracPart = parts[1] ?? "";
  const combined = `${wholePart}${fracPart}`;

  return {
    negative,
    digits: BigInt(combined),
    scale: fracPart.length,
  };
}

export function toMinorUnitsFromDecimalString(
  decimalAmount: string,
  currencyCode: CurrencyCode,
  roundingMode: RoundingMode = "HALF_UP"
): number {
  const { minorDecimals } = SUPPORTED_CURRENCIES[currencyCode];
  const parsed = parseExactDecimal(decimalAmount);
  const signedDigits = parsed.negative ? -parsed.digits : parsed.digits;

  let minorBigInt: bigint;
  if (parsed.scale <= minorDecimals) {
    const scaleFactor = 10n ** BigInt(minorDecimals - parsed.scale);
    minorBigInt = signedDigits * scaleFactor;
  } else {
    const divisor = 10n ** BigInt(parsed.scale - minorDecimals);
    minorBigInt = roundScaledDivision(signedDigits, divisor, roundingMode);
  }

  const result = Number(minorBigInt);
  return assertSafeMinorAmount(result);
}

export function formatMinorCurrency(
  amountMinor: number,
  currencyCode: CurrencyCode
): string {
  assertSafeMinorAmount(amountMinor);
  const { minorDecimals } = SUPPORTED_CURRENCIES[currencyCode];

  const negative = amountMinor < 0;
  const absStr = Math.abs(amountMinor).toString();

  if (minorDecimals === 0) {
    return `${currencyCode} ${negative ? "-" : ""}${absStr}`;
  }

  const padded = absStr.padStart(minorDecimals + 1, "0");
  const whole = padded.slice(0, padded.length - minorDecimals);
  const frac = padded.slice(padded.length - minorDecimals);

  return `${currencyCode} ${negative ? "-" : ""}${whole}.${frac}`;
}

export function convertCurrencyMinor(params: {
  amountMinor: number;
  sourceCurrency: CurrencyCode;
  targetCurrency: CurrencyCode;
  fxRate: string;
  roundingMode?: RoundingMode;
}): {
  sourceCurrency: CurrencyCode;
  targetCurrency: CurrencyCode;
  originalAmountMinor: number;
  convertedAmountMinor: number;
  fxRate: string;
  roundingMode: RoundingMode;
} {
  const {
    amountMinor,
    sourceCurrency,
    targetCurrency,
    fxRate,
    roundingMode = "HALF_UP",
  } = params;

  assertSafeMinorAmount(amountMinor);
  const parsedRate = parseExactDecimal(fxRate);
  if (parsedRate.negative || parsedRate.digits <= 0n) {
    throw new Error(`FX rate must be strictly positive. Received: "${fxRate}"`);
  }

  if (sourceCurrency === targetCurrency) {
    return {
      sourceCurrency,
      targetCurrency,
      originalAmountMinor: amountMinor,
      convertedAmountMinor: amountMinor,
      fxRate: "1",
      roundingMode,
    };
  }

  const sourceDecimals = SUPPORTED_CURRENCIES[sourceCurrency].minorDecimals;
  const targetDecimals = SUPPORTED_CURRENCIES[targetCurrency].minorDecimals;

  // converted_minor = amount_minor * 10^(targetDecimals - sourceDecimals) * (rateDigits / 10^rateScale)
  const numeratorPower = Math.max(0, targetDecimals - sourceDecimals);
  const denominatorPower =
    parsedRate.scale + Math.max(0, sourceDecimals - targetDecimals);

  const numerator =
    BigInt(amountMinor) * parsedRate.digits * 10n ** BigInt(numeratorPower);
  const denominator = 10n ** BigInt(denominatorPower);

  const convertedBigInt = roundScaledDivision(numerator, denominator, roundingMode);
  const convertedAmountMinor = assertSafeMinorAmount(Number(convertedBigInt));

  return {
    sourceCurrency,
    targetCurrency,
    originalAmountMinor: amountMinor,
    convertedAmountMinor,
    fxRate,
    roundingMode,
  };
}