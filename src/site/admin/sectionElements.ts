import type { ElementInterface } from "../../helpers/Interfaces";

interface ElementPosition {
  element: ElementInterface;
  parent?: ElementInterface;
  index: number;
}

export const isHtmlElement = (element: ElementInterface) => /^(rawhtml|html|embed)$/i.test(element.elementType || "");

export function indexSectionElements(elements: ElementInterface[]) {
  const byId = new Map<string, ElementPosition>();
  const html: ElementInterface[] = [];
  const visit = (items: ElementInterface[], parent?: ElementInterface) => {
    items.forEach((element, index) => {
      if (element.id && !byId.has(element.id)) byId.set(element.id, { element, parent, index });
      if (isHtmlElement(element)) html.push(element);
      if (element.elements?.length) visit(element.elements, element);
    });
  };
  visit(elements);
  return { byId, html };
}
