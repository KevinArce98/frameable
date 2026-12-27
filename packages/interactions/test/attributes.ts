const NOT_COMPARED = ['id', 'style', 'data-testid'];

export function attributesIn(root: ParentNode): string {
  const elements = [
    ...root.querySelectorAll('[id], .frameable-transformer, .frameable-transformer *'),
  ];
  const entries = elements.map(element => [
    element.id || element.className,
    [...element.attributes]
      .filter(({ name }) => !NOT_COMPARED.includes(name))
      .map(({ name, value }) => (value ? `${name}="${value}"` : name))
      .sort()
      .join(' '),
  ]);
  return entries
    .map(([name, attributes]) => `${name}\n  ${attributes || 'no attributes'}\n`)
    .join('');
}

export const attributesFile = (state: string) =>
  `../../interactions/test/__snapshots__/attributes.${state}.txt`;
