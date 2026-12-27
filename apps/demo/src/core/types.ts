// Shared by the Node pipeline and the browser page. Keep it free of DOM and Node APIs.

/** One run of text on a page. Coordinates are in points from the top-left of the page as displayed. */
export type Item = { s: string; x: number; y: number; w: number; h: number };

export type Line = { items: Item[]; y: number; h: number; text: string };

export type Page = {
  n: number;            // physical page number in the PDF, starts at 1
  label: string | null; // page number printed on the page, e.g. "131" or "I-5"
  w: number;
  h: number;
  items: Item[];
  /** Set when the page is printed sideways: it was turned clockwise by this much, and `w`, `h` and `items` are those of the turned page. */
  turn?: 90 | 270;
};

export type ChapterKey =
  | "cover" | "timetable" | "contents" | "summary" | "definitions" | "glossary" | "forward"
  | "risk" | "waivers" | "about" | "parties" | "corporate" | "industry" | "regulation" | "history"
  | "business" | "controlling" | "connected" | "directors" | "shareholders" | "capital" | "financial"
  | "proceeds" | "cornerstone" | "underwriting" | "structure" | "apply"
  | "accountants" | "interim" | "proforma" | "forecast" | "property" | "statutory" | "documents" | "appendix" | "other";

export type Chapter = { key: ChapterKey; title: string; from: number; to: number };

/** x, y, w, h as fractions of the page, so they fit any rendering size. */
export type Box = [number, number, number, number];
