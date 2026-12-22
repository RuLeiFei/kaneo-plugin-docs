import { defineWeb } from "@kaneo/plugin-sdk/web";
import { BookOpen } from "lucide-react";
import { DocsPage } from "./web/docs-page.js";
import "./web.css";

export default defineWeb({
  pages: [
    {
      id: "wiki",
      title: "Документация",
      icon: BookOpen,
      component: DocsPage,
    },
  ],
});
