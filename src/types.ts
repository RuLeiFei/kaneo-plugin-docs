export type DocRecord = {
  id: string;
  title: string;
  slug: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
};

export type DocSummary = Pick<
  DocRecord,
  "id" | "title" | "slug" | "createdAt" | "updatedAt"
>;

export type DocListResponse = {
  docs: DocSummary[];
};

export type DocResponse = {
  doc: DocRecord;
};

export type AccessResponse = {
  canEdit: boolean;
};

export type UploadedFile = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
};

export type FileUploadResponse = {
  file: UploadedFile;
};

export type DocSearchResult = {
  id: string;
  title: string;
  slug: string;
  updatedAt: string;
  snippet: string;
};

export type DocSearchResponse = {
  results: DocSearchResult[];
};
