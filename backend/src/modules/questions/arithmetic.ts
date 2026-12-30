/**
 * Evaluates + - * / ^ and parentheses, so numeric answers can be recomputed without eval().
 * Returns null for anything it does not understand.
 */
export function evaluate(expression: string): number | null {
  const tokens = expression.replace(/\s+/g, '').match(/\d+(?:\.\d+)?|[-+*/^()]|./g) ?? [];
  let position = 0;
  const peek = () => tokens[position];
  const take = () => tokens[position++];

  function sum(): number {
    let value = product();
    while (peek() === '+' || peek() === '-') value = take() === '+' ? value + product() : value - product();
    return value;
  }
  function product(): number {
    let value = signed();
    while (peek() === '*' || peek() === '/') value = take() === '*' ? value * signed() : value / signed();
    return value;
  }
  // Unary minus binds looser than ^, so -2^2 is -4.
  function signed(): number {
    if (peek() === '-') {
      take();
      return -signed();
    }
    return power();
  }
  function power(): number {
    const base = atom();
    if (peek() !== '^') return base;
    take();
    return base ** signed();
  }
  function atom(): number {
    const token = take();
    if (token === '(') {
      const value = sum();
      return take() === ')' ? value : NaN;
    }
    return token !== undefined && /^\d/.test(token) ? Number(token) : NaN;
  }

  if (tokens.length === 0 || tokens.length > 100) return null;
  const result = sum();
  return position === tokens.length && Number.isFinite(result) ? result : null;
}
