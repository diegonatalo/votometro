const SMALL = new Set(["DE", "DA", "DO", "DAS", "DOS", "DEL", "E", "NA", "NO", "NAS", "NOS"]);
/** Numerais romanos até 39, como em "Pio XII". */
const ROMAN = /^(?=.)X{0,3}(IX|IV|V?I{0,3})$/;

/** Nome de município do TSE, todo em maiúsculas, na grafia comum. */
export const titleCase = (name: string): string =>
  name
    .split(" ")
    .map((word, i) => {
      const upper = word.toLocaleUpperCase("pt-BR");
      if (i > 0 && ROMAN.test(upper)) return upper;
      const lower = word.toLocaleLowerCase("pt-BR");
      if (i > 0 && SMALL.has(upper)) return lower;
      return lower.replace(/(^|['\-])(\p{L})/gu, (_m, before: string, letter: string) => before + letter.toLocaleUpperCase("pt-BR"));
    })
    .join(" ");
