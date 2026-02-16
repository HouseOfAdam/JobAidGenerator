import { useState, useCallback, useRef } from "react";
import mammoth from "mammoth";

const WORKDAY_MODULES = {
  "HCM Core": ["Hire Employee", "Job Change - Transfer", "Job Change - Promotion", "Terminate Employee", "Create Position", "Edit Position", "Change Organization Assignment", "Edit Worker Additional Data", "Manage Worker Documents"],
  "Compensation": ["Request Compensation Change", "Propose Compensation", "Run Compensation Review", "Create Compensation Package"],
  "Benefits": ["Open Enrollment", "Life Event Change", "Benefit Elections - New Hire", "Manage Dependents/Beneficiaries"],
  "Absence Management": ["Request Time Off", "Request Leave of Absence", "Correct Time Off", "View/Manage Balances"],
  "Time Tracking": ["Enter Time (Web/Mobile)", "Approve Time", "Time Clock Events", "Manage Time Calc Tags"],
  "Recruiting": ["Create Job Requisition", "Screen & Evaluate Candidates", "Extend Offer", "Move to Hire"],
  "Talent Management": ["Performance Review Cycle", "Create/Manage Goals", "Succession Planning", "Manage Talent Pools"],
  "Learning": ["Enroll in Course", "Assign Required Training", "Create/Manage Course Content"],
  "Payroll": ["Run Payroll", "Create One-Time Payment", "View Payslip", "Manage Tax Elections"],
  "Onboarding": ["Complete Onboarding Tasks", "Configure Onboarding Steps"],
  "Financials - GL": ["Create Journal Entry", "Period/Year-End Close", "Account Certification", "Financial Reports"],
  "Accounts Payable": ["Create Supplier Invoice", "Process Supplier Payments", "Create/Manage Supplier"],
  "Accounts Receivable": ["Create Customer Invoice", "Apply Customer Payment", "Collections & Dunning"],
  "Expense Management": ["Create Expense Report", "Approve Expense Report", "Manage Expense Policies"],
  "Procurement": ["Create Purchase Requisition", "Create Purchase Order", "Receipt & Invoice Matching", "Manage Supplier Contracts"],
  "Asset Management": ["Capitalize Asset", "Run Depreciation", "Dispose/Retire Asset"],
  "Banking & Settlement": ["Bank Reconciliation", "Manage Bank Accounts"],
  "Budgets": ["Create/Load Budget", "Budget Amendment", "Budget Check"],
};

const AUDIENCES = ["Employee", "Manager", "HR Partner", "HR Admin", "Recruiter", "Compensation Analyst", "Benefits Analyst", "Payroll Analyst", "Finance Analyst", "Accountant", "Controller", "Executive", "AP Clerk", "AR Analyst", "Buyer", "Procurement Manager", "Budget Analyst", "System Admin"];

const DETAIL_LEVELS = [
  { id: "quick", label: "Quick Reference Card", desc: "1-2 page summary, key steps only" },
  { id: "standard", label: "Standard Job Aid", desc: "Step-by-step with screenshots placeholders" },
  { id: "comprehensive", label: "Comprehensive Guide", desc: "Full detail with field references, tips, conditional paths" },
];

const DEFAULT_BRAND = {
  clientName: "",
  primaryColor: "#1B3A5C",
  secondaryColor: "#E8913A",
  accentColor: "#2E75B6",
  fontHeading: "Calibri",
  fontBody: "Calibri",
  confidentialityText: "CONFIDENTIAL - For internal use only. Do not distribute without authorization.",
  documentPrefix: "JA",
  logoDataUrl: null,
  logoFileName: "",
  logoWidth: 0,
  logoHeight: 0,
};

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return { r, g, b };
}

function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("");
}

function colorDistance(c1, c2) {
  return Math.sqrt((c1[0] - c2[0]) ** 2 + (c1[1] - c2[1]) ** 2 + (c1[2] - c2[2]) ** 2);
}

function extractColorsFromImage(imageDataUrl) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxDim = 100;
      const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;

      // Collect non-white, non-black, non-transparent pixels
      const pixels = [];
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 128) continue;
        const brightness = (r + g + b) / 3;
        const saturation = Math.max(r, g, b) - Math.min(r, g, b);
        if (brightness > 240 || brightness < 15) continue;
        if (saturation < 10 && brightness > 200) continue; // skip near-white greys
        pixels.push([r, g, b]);
      }

      if (pixels.length < 5) {
        resolve({ primary: "#1B3A5C", secondary: "#E8913A", accent: "#2E75B6" });
        return;
      }

      // Simple k-means-ish clustering: pick distinct dominant colors
      // Sort by frequency using a color bucket approach
      const bucketSize = 24;
      const buckets = {};
      pixels.forEach(([r, g, b]) => {
        const key = `${Math.floor(r / bucketSize)}-${Math.floor(g / bucketSize)}-${Math.floor(b / bucketSize)}`;
        if (!buckets[key]) buckets[key] = { sum: [0, 0, 0], count: 0 };
        buckets[key].sum[0] += r;
        buckets[key].sum[1] += g;
        buckets[key].sum[2] += b;
        buckets[key].count++;
      });

      const sorted = Object.values(buckets)
        .map((b) => ({ color: [b.sum[0] / b.count, b.sum[1] / b.count, b.sum[2] / b.count], count: b.count }))
        .sort((a, b) => b.count - a.count);

      const picked = [sorted[0].color];
      for (let i = 1; i < sorted.length && picked.length < 3; i++) {
        const tooClose = picked.some((p) => colorDistance(p, sorted[i].color) < 60);
        if (!tooClose) picked.push(sorted[i].color);
      }

      // Fill with defaults if we didn't find enough
      while (picked.length < 3) picked.push(picked.length === 1 ? [232, 145, 58] : [46, 117, 182]);

      // Sort by brightness: darkest = primary, mid = accent, lightest = secondary
      picked.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));

      resolve({
        primary: rgbToHex(...picked[0]),
        secondary: rgbToHex(...picked[picked.length - 1]),
        accent: rgbToHex(...picked[1]),
      });
    };
    img.src = imageDataUrl;
  });
}

function lightenColor(hex, factor = 0.85) {
  const { r, g, b } = hexToRgb(hex);
  const lr = Math.round(r + (255 - r) * factor);
  const lg = Math.round(g + (255 - g) * factor);
  const lb = Math.round(b + (255 - b) * factor);
  return `${lr.toString(16).padStart(2, "0")}${lg.toString(16).padStart(2, "0")}${lb.toString(16).padStart(2, "0")}`.toUpperCase();
}

export default function App() {
  const [activeTab, setActiveTab] = useState("brand");
  const [apiKey, setApiKey] = useState(() => {
    try { return sessionStorage.getItem("anthropic_api_key") || ""; } catch { return ""; }
  });
  const [serverHasKey, setServerHasKey] = useState(false);

  // Check if the server has an API key configured on mount
  useState(() => {
    fetch("/api/config").then(r => r.json()).then(data => {
      if (data.hasServerKey) setServerHasKey(true);
    }).catch(() => {});
  });
  const [brand, setBrand] = useState({ ...DEFAULT_BRAND });
  const [selectedModule, setSelectedModule] = useState("");
  const [selectedProcess, setSelectedProcess] = useState("");
  const [selectedAudiences, setSelectedAudiences] = useState([]);
  const [detailLevel, setDetailLevel] = useState("standard");
  const [configContext, setConfigContext] = useState("");
  const [bpImportData, setBpImportData] = useState(null);
  const [bpImportRaw, setBpImportRaw] = useState("");
  const [bpFileName, setBpFileName] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatedContent, setGeneratedContent] = useState(null);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [repository, setRepository] = useState([]);
  const [repoFilter, setRepoFilter] = useState("all");
  const fileInputRef = useRef(null);
  const logoInputRef = useRef(null);
  const templateInputRef = useRef(null);
  const [extractingColors, setExtractingColors] = useState(false);

  // Template management state
  const [engagementType, setEngagementType] = useState(null); // "new" | "existing"
  const [templatePageSetup, setTemplatePageSetup] = useState({
    orientation: "landscape",
    marginTop: "0.5",
    marginBottom: "0.5",
    marginLeft: "0.75",
    marginRight: "0.75",
  });
  const [template, setTemplate] = useState({
    status: "draft", // draft | iterating | approved
    version: 1,
    feedbackHistory: [], // [{version, feedback, timestamp}]
    currentFeedback: "",
    customInstructions: "", // accumulated formatting rules derived from feedback
    uploadedTemplateName: "",
    uploadedTemplateContent: "", // extracted text/structure from uploaded .doc
    approvedAt: null,
    examples: [], // [{id, fileName, content, annotations, addedAt}]
  });
  const exampleInputRef = useRef(null);

  // Parse a .doc/.docx/.html/.pdf file to extract readable text content
  async function extractDocContent(file) {
    const text = await file.text();
    const plain = text
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<\/?(p|div|br|tr|li|h[1-6])[^>]*>/gi, "\n")
      .replace(/<\/?(td|th)[^>]*>/gi, " | ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#\d+;/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+/g, " ")
      .trim();
    return plain;
  }

  // Deep structural analysis of a template document
  function analyzeTemplateStructure(rawText, fileName) {
    const analysis = { fileName, sections: [], patterns: {} };

    // Detect if it's HTML-based (Word HTML .doc) or plain text
    const isHtml = rawText.includes("<html") || rawText.includes("<body") || rawText.includes("<w:") || rawText.includes("</p>");

    if (isHtml) {
      // --- HTML-based template analysis ---

      // 1. Extract the ordered section structure (headings in order)
      const headingRegex = /<(h[1-6])[^>]*>([\s\S]*?)<\/\1>/gi;
      let m;
      const headings = [];
      while ((m = headingRegex.exec(rawText)) !== null) {
        const level = parseInt(m[1][1]);
        const text = m[2].replace(/<[^>]+>/g, "").replace(/&\w+;/g, " ").trim();
        if (text) headings.push({ level, text });
      }

      // Also look for bold paragraphs that act as section headers (common in Word exports)
      const boldHeaderRegex = /<p[^>]*>\s*<b[^>]*>([\s\S]*?)<\/b>\s*<\/p>/gi;
      while ((m = boldHeaderRegex.exec(rawText)) !== null) {
        const text = m[1].replace(/<[^>]+>/g, "").replace(/&\w+;/g, " ").trim();
        if (text && text.length < 80 && text.length > 2) headings.push({ level: 3, text });
      }

      // Word-style headings via class/style
      const wordHeadingRegex = /<p[^>]*class="?[^"]*(?:Heading|heading|MsoTitle|MsoSubtitle)[^"]*"?[^>]*>([\s\S]*?)<\/p>/gi;
      while ((m = wordHeadingRegex.exec(rawText)) !== null) {
        const text = m[1].replace(/<[^>]+>/g, "").replace(/&\w+;/g, " ").trim();
        if (text) headings.push({ level: 2, text });
      }

      analysis.sections = headings.slice(0, 20);

      // 2. Extract table structures (column headers tell us what data tables expect)
      const tableHeaderRegex = /<tr[^>]*>\s*((?:<t[hd][^>]*>[\s\S]*?<\/t[hd]>\s*)+)<\/tr>/gi;
      const tables = [];
      while ((m = tableHeaderRegex.exec(rawText)) !== null) {
        const cells = [];
        const cellRegex = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
        let cm;
        while ((cm = cellRegex.exec(m[1])) !== null) {
          const val = cm[1].replace(/<[^>]+>/g, "").replace(/&\w+;/g, " ").trim();
          if (val) cells.push(val);
        }
        if (cells.length >= 2 && cells.length <= 10) tables.push(cells);
      }
      analysis.patterns.tables = [...new Map(tables.map((t) => [t.join("|"), t])).values()].slice(0, 5);

      // 3. Detect step numbering patterns
      const stepPatterns = [];
      const stepRegex = /(?:step\s*(\d+)|(\d+)\.\s+[A-Z])/gi;
      while ((m = stepRegex.exec(rawText)) !== null) {
        stepPatterns.push(m[0].replace(/<[^>]+>/g, "").trim());
      }
      analysis.patterns.stepFormat = stepPatterns.slice(0, 5);

      // 4. Detect callout/tip patterns
      const tipPatterns = [];
      const tipRegex = /(?:tip|note|important|warning|caution|best practice|reminder)[\s:]+([^<\n]{10,100})/gi;
      while ((m = tipRegex.exec(rawText)) !== null) {
        tipPatterns.push(m[0].replace(/<[^>]+>/g, "").trim());
      }
      analysis.patterns.tipFormat = tipPatterns.slice(0, 3);

      // 5. Detect navigation path format
      const navPatterns = [];
      const navRegex = /(?:navigate to|navigation|go to|path|menu)\s*:?\s*([^<\n]{5,150})/gi;
      while ((m = navRegex.exec(rawText)) !== null) {
        navPatterns.push(m[0].replace(/<[^>]+>/g, "").trim());
      }
      analysis.patterns.navigationFormat = navPatterns.slice(0, 3);

      // 6. Extract full text content preserving structure markers
      const structuredText = rawText
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<(h[1-6])[^>]*>/gi, "\n[HEADING] ")
        .replace(/<\/(h[1-6])>/gi, "\n")
        .replace(/<tr[^>]*>/gi, "\n[ROW] ")
        .replace(/<\/tr>/gi, "")
        .replace(/<t[hd][^>]*>/gi, " [CELL] ")
        .replace(/<\/t[hd]>/gi, "")
        .replace(/<li[^>]*>/gi, "\n[BULLET] ")
        .replace(/<\/li>/gi, "")
        .replace(/<\/?(p|div|br)[^>]*>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#\d+;/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .replace(/[ \t]+/g, " ")
        .trim();

      analysis.structuredContent = structuredText.substring(0, 3500);
    } else {
      // --- Plain text fallback ---
      analysis.structuredContent = rawText.substring(0, 3500);
      // Try to detect sections from all-caps or numbered lines
      const lines = rawText.split("\n").filter((l) => l.trim());
      analysis.sections = lines
        .filter((l) => l.trim().length < 60 && (l.trim() === l.trim().toUpperCase() || /^\d+[\.\)]\s/.test(l.trim())))
        .slice(0, 15)
        .map((l) => ({ level: 2, text: l.trim() }));
    }

    return analysis;
  }

  // Build structured template instructions from analysis
  function buildTemplateInstructions(analysis) {
    let instructions = `TEMPLATE STRUCTURE BLUEPRINT (from "${analysis.fileName}"):\n\n`;

    if (analysis.sections.length > 0) {
      instructions += `DOCUMENT SECTION ORDER (replicate this exact sequence):\n`;
      analysis.sections.forEach((s, i) => {
        instructions += `  ${i + 1}. ${"  ".repeat(s.level - 1)}${s.text}\n`;
      });
      instructions += "\n";
    }

    if (analysis.patterns.tables?.length > 0) {
      instructions += `TABLE STRUCTURES (use these exact column headers):\n`;
      analysis.patterns.tables.forEach((t) => {
        instructions += `  Table columns: ${t.join(" | ")}\n`;
      });
      instructions += "\n";
    }

    if (analysis.patterns.stepFormat?.length > 0) {
      instructions += `STEP NUMBERING PATTERN (match this format):\n`;
      analysis.patterns.stepFormat.forEach((s) => { instructions += `  Example: "${s}"\n`; });
      instructions += "\n";
    }

    if (analysis.patterns.navigationFormat?.length > 0) {
      instructions += `NAVIGATION PATH FORMAT (replicate this style):\n`;
      analysis.patterns.navigationFormat.forEach((n) => { instructions += `  Example: "${n}"\n`; });
      instructions += "\n";
    }

    if (analysis.patterns.tipFormat?.length > 0) {
      instructions += `TIP/CALLOUT FORMAT (match this style):\n`;
      analysis.patterns.tipFormat.forEach((t) => { instructions += `  Example: "${t}"\n`; });
      instructions += "\n";
    }

    instructions += `FULL TEMPLATE CONTENT (study this for tone, vocabulary, detail level, and structure):\n${analysis.structuredContent}\n`;

    return instructions;
  }

  // Handle example job aid upload
  const handleExampleUpload = useCallback(async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
      try {
        const rawText = await file.text();
        const analysis = analyzeTemplateStructure(rawText, file.name);
        // Use the structured content (preserves [HEADING], [ROW], [CELL], [BULLET] markers)
        const content = analysis.structuredContent || (await extractDocContent(file));
        const truncated = content.substring(0, 4000);
        const newExample = {
          id: Date.now().toString(36) + Math.random().toString(36).substr(2, 4),
          fileName: file.name,
          content: truncated,
          annotations: "",
          addedAt: new Date().toISOString(),
        };
        setTemplate((t) => ({
          ...t,
          examples: [...t.examples, newExample],
        }));
      } catch (err) {
        console.error(`Failed to parse example ${file.name}:`, err);
      }
    }
    // Reset file input
    if (exampleInputRef.current) exampleInputRef.current.value = "";
  }, []);

  // Update example annotations
  const updateExampleAnnotations = useCallback((id, annotations) => {
    setTemplate((t) => ({
      ...t,
      examples: t.examples.map((ex) => ex.id === id ? { ...ex, annotations } : ex),
    }));
  }, []);

  // Remove example
  const removeExample = useCallback((id) => {
    setTemplate((t) => ({
      ...t,
      examples: t.examples.filter((ex) => ex.id !== id),
    }));
  }, []);

  // Handle uploaded approved template — supports .doc (HTML), .docx (via mammoth), .html
  const handleTemplateUpload = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const setError = (msg) => {
      setTemplate((t) => ({
        ...t, status: "approved", uploadedTemplateName: file.name,
        uploadedTemplateContent: `⚠ ${msg}`,
        customInstructions: "", _rawTemplateHtml: "",
        approvedAt: new Date().toISOString(),
      }));
    };

    try {
      let htmlContent = "";

      // Check if it's a ZIP (docx) by reading first bytes
      const headerBytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      const isZip = headerBytes[0] === 0x50 && headerBytes[1] === 0x4B;

      if (isZip || file.name.toLowerCase().endsWith(".docx")) {
        // ─── .docx: convert to HTML via mammoth ───
        try {
          const arrayBuffer = await file.arrayBuffer();
          const result = await mammoth.convertToHtml({ arrayBuffer });
          htmlContent = result.value || "";
          if (!htmlContent || htmlContent.length < 20) {
            setError("Mammoth converted the .docx but produced no content. Try saving as .htm from Word instead.");
            return;
          }
          // Wrap in full HTML doc with user-configured page setup
          const pgW = templatePageSetup.orientation === "landscape" ? "11in" : "8.5in";
          const pgH = templatePageSetup.orientation === "landscape" ? "8.5in" : "11in";
          htmlContent = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><style>
            @page { size: ${pgW} ${pgH}; margin: ${templatePageSetup.marginTop}in ${templatePageSetup.marginRight}in ${templatePageSetup.marginBottom}in ${templatePageSetup.marginLeft}in; mso-page-orientation: ${templatePageSetup.orientation}; }
            body { font-family: Calibri, sans-serif; font-size: 11pt; }
            table { border-collapse: collapse; width: 100%; }
            td, th { border: 1px solid #999; padding: 6px 10px; }
          </style></head><body>${htmlContent}</body></html>`;
        } catch (mammothErr) {
          console.error("Mammoth failed:", mammothErr);
          setError(`Could not parse .docx: ${mammothErr.message}. Save as "Web Page (.htm)" from Word for best results.`);
          return;
        }
      } else {
        // ─── .doc or .html: read as text ───
        htmlContent = await file.text();
      }

      // Validate it's actually HTML
      const hasHtmlMarkers = htmlContent.includes("<") && (
        htmlContent.includes("<html") || htmlContent.includes("<body") ||
        htmlContent.includes("<table") || htmlContent.includes("<div") ||
        htmlContent.includes("<p") || htmlContent.includes("<h1") ||
        htmlContent.includes("<w:")
      );

      if (!hasHtmlMarkers) {
        setError("File does not appear to contain HTML. For Word documents, save as 'Web Page (.htm)' or 'Word 97-2003 (.doc)' format.");
        return;
      }

      // ─── Parse the HTML to extract the reusable shell ───
      const headMatch = htmlContent.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
      const headContent = headMatch ? headMatch[1] : "";

      const styleBlocks = [];
      const styleRegex = /<style[^>]*>([\s\S]*?)<\/style>/gi;
      let sm;
      while ((sm = styleRegex.exec(htmlContent)) !== null) styleBlocks.push(sm[0]);
      const allStyles = styleBlocks.join("\n");

      const isLandscape = /landscape/i.test(htmlContent) ||
        /size:\s*11in\s+8\.5in/i.test(htmlContent) ||
        /mso-page-orientation:\s*landscape/i.test(htmlContent) ||
        /pgSz[^>]*w="15840"/i.test(htmlContent) ||
        /page-size:\s*landscape/i.test(htmlContent);

      const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*)<\/body>/i);
      const bodyHtml = bodyMatch ? bodyMatch[1] : htmlContent;

      const headerMatch = bodyHtml.match(/<div[^>]*style="[^"]*mso-element:\s*header[^"]*"[^>]*>[\s\S]*?<\/div>/i) ||
        bodyHtml.match(/<div[^>]*class="[^"]*(?:header|Header|MsoHeader)[^"]*"[^>]*>[\s\S]*?<\/div>/i);
      const footerMatch = bodyHtml.match(/<div[^>]*style="[^"]*mso-element:\s*footer[^"]*"[^>]*>[\s\S]*?<\/div>/i) ||
        bodyHtml.match(/<div[^>]*class="[^"]*(?:footer|Footer|MsoFooter)[^"]*"[^>]*>[\s\S]*?<\/div>/i);

      const htmlTagMatch = htmlContent.match(/<html[^>]*>/i);
      const bodyTagMatch = htmlContent.match(/<body[^>]*>/i);

      const colorMatches = [...new Set((allStyles.match(/color:\s*#[0-9a-fA-F]{3,8}/gi) || []).map(c => c.replace(/color:\s*/i, "").trim()))];
      const bgColorMatches = [...new Set((allStyles.match(/background(?:-color)?:\s*#[0-9a-fA-F]{3,8}/gi) || []).map(c => c.replace(/background(?:-color)?:\s*/i, "").trim()))];
      const allDetectedColors = [...new Set([...colorMatches, ...bgColorMatches])];

      // Search ENTIRE document (not just style blocks) for all color formats
      // Hex colors: #0070C0, #fff, #FF6600
      const hexColors = [...new Set((htmlContent.match(/color:\s*#[0-9a-fA-F]{3,8}/gi) || []).map(c => c.replace(/color:\s*/i, "").trim()))];
      const bgHexColors = [...new Set((htmlContent.match(/background(?:-color)?:\s*#[0-9a-fA-F]{3,8}/gi) || []).map(c => c.replace(/background(?:-color)?:\s*/i, "").trim()))];
      // RGB colors: rgb(0, 112, 192)
      const rgbColors = [...new Set((htmlContent.match(/color:\s*rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)/gi) || []).map(c => {
        const m = c.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
        if (m) return `#${parseInt(m[1]).toString(16).padStart(2,"0")}${parseInt(m[2]).toString(16).padStart(2,"0")}${parseInt(m[3]).toString(16).padStart(2,"0")}`;
        return null;
      }).filter(Boolean))];
      // Named colors commonly used in Word
      const namedColorMap = { blue: "#0000FF", red: "#FF0000", green: "#008000", navy: "#000080", darkblue: "#00008B", royalblue: "#4169E1", black: "#000000", white: "#FFFFFF", gray: "#808080", grey: "#808080", orange: "#FFA500", purple: "#800080", teal: "#008080" };
      const namedColors = [...new Set((htmlContent.match(/color:\s*([a-zA-Z]+)\s*[;}"]/gi) || [])
        .map(c => { const n = c.replace(/color:\s*/i, "").replace(/[;}"]/g, "").trim().toLowerCase(); return namedColorMap[n] || null; })
        .filter(Boolean))];

      const allColors = [...new Set([...hexColors, ...bgHexColors, ...rgbColors, ...namedColors])]
        .filter(c => c !== "#000000" && c !== "#FFFFFF" && c !== "#ffffff" && c !== "#000" && c !== "#fff"); // Filter out black/white noise

      // Search entire document for fonts (not just style blocks — mammoth uses inline styles)
      const fontMatches = [...new Set((htmlContent.match(/font-family:\s*[^;}"]+/gi) || [])
        .map(f => f.replace(/font-family:\s*/i, "").trim().split(",")[0].replace(/['"]/g, "").trim())
        .filter(f => f && f.length > 1 && f.length < 40 && !f.includes("Symbol") && !f.includes("Wingding")))
      ];

      const plainPreview = bodyHtml
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim()
        .substring(0, 400);

      const contentRef = bodyHtml
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
        .replace(/<\/?(p|div|br|tr|li|h[1-6])[^>]*>/gi, "\n")
        .replace(/<\/?(td|th)[^>]*>/gi, " | ")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
        .replace(/&#\d+;/g, "").replace(/\n{3,}/g, "\n\n").replace(/[ \t]+/g, " ")
        .trim().substring(0, 3000);

      const uiSummary = [
        `✓ Parsed successfully (${(htmlContent.length / 1024).toFixed(0)}KB HTML)`,
        `Orientation: ${isLandscape ? "LANDSCAPE" : "Portrait"}`,
        `Styles: ${styleBlocks.length} block(s)`,
        allColors.length > 0 ? `Colors: ${allColors.slice(0, 8).join(", ")}` : "Colors: none detected",
        fontMatches.length > 0 ? `Fonts: ${fontMatches.slice(0, 4).join(", ")}` : null,
        headerMatch ? "Page header: Yes" : "Page header: No",
        footerMatch ? "Page footer: Yes" : "Page footer: No",
        `Preview: ${plainPreview.substring(0, 120)}...`,
      ].filter(Boolean).join("\n");

      setTemplate((t) => ({
        ...t,
        status: "approved",
        uploadedTemplateName: file.name,
        uploadedTemplateContent: uiSummary,
        customInstructions: contentRef,
        _rawTemplateHtml: htmlContent,
        _htmlTag: htmlTagMatch ? htmlTagMatch[0] : "<html>",
        _bodyTag: bodyTagMatch ? bodyTagMatch[0] : "<body>",
        _templateHead: headContent,
        _templateStyles: allStyles,
        _templateHeader: headerMatch ? headerMatch[0] : "",
        _templateFooter: footerMatch ? footerMatch[0] : "",
        _isLandscape: isLandscape,
        _templateColors: allColors,
        _templateFonts: fontMatches,
        approvedAt: new Date().toISOString(),
      }));
    } catch (err) {
      console.error("Template parse error:", err);
      setError(`Parse error: ${err.message}. Try saving as .htm from Word.`);
    }
  }, []);

  // Submit template feedback and iterate
  const submitTemplateFeedback = useCallback(() => {
    if (!template.currentFeedback.trim()) return;
    const newVersion = template.version + 1;
    const feedbackEntry = {
      version: template.version,
      feedback: template.currentFeedback,
      timestamp: new Date().toISOString(),
    };

    // Accumulate feedback into custom instructions
    const updatedInstructions = template.customInstructions
      ? `${template.customInstructions}\n\nCLIENT FEEDBACK (Round ${template.version}): ${template.currentFeedback}`
      : `CLIENT FEEDBACK (Round ${template.version}): ${template.currentFeedback}`;

    setTemplate((t) => ({
      ...t,
      version: newVersion,
      feedbackHistory: [...t.feedbackHistory, feedbackEntry],
      currentFeedback: "",
      customInstructions: updatedInstructions,
      status: "iterating",
    }));
  }, [template]);

  // Approve the current template
  const approveTemplate = useCallback(() => {
    setTemplate((t) => ({
      ...t,
      status: "approved",
      approvedAt: new Date().toISOString(),
    }));
  }, []);

  // Reset template to start over
  const resetTemplate = useCallback(() => {
    setTemplate({
      status: "draft",
      version: 1,
      feedbackHistory: [],
      currentFeedback: "",
      customInstructions: "",
      uploadedTemplateName: "",
      uploadedTemplateContent: "",
      approvedAt: null,
      examples: [],
    });
    setEngagementType(null);
  }, []);

  // Approve current job aid into repository and reset for next process
  const approveToRepository = useCallback(() => {
    if (!generatedContent || generatedContent.error) return;
    const entry = {
      id: Date.now().toString(36) + Math.random().toString(36).substr(2, 4),
      approvedAt: new Date().toISOString(),
      module: selectedModule,
      process: selectedProcess,
      audiences: [...selectedAudiences],
      detailLevel,
      content: { ...generatedContent },
      previewHtml,
      brand: { ...brand },
      status: "approved",
      notes: "",
      bpFileName: bpFileName || null,
    };
    setRepository((prev) => [entry, ...prev]);
    // Reset process fields for next job aid, keep branding & BP import
    setSelectedProcess("");
    setSelectedAudiences([]);
    setGeneratedContent(null);
    setPreviewHtml("");
    setActiveTab("repository");
  }, [generatedContent, selectedModule, selectedProcess, selectedAudiences, detailLevel, previewHtml, brand, bpFileName]);

  // Remove from repository
  const removeFromRepo = useCallback((id) => {
    setRepository((prev) => prev.filter((r) => r.id !== id));
  }, []);

  // Update status in repository
  const updateRepoStatus = useCallback((id, status) => {
    setRepository((prev) => prev.map((r) => r.id === id ? { ...r, status } : r));
  }, []);

  // Update notes in repository
  const updateRepoNotes = useCallback((id, notes) => {
    setRepository((prev) => prev.map((r) => r.id === id ? { ...r, notes } : r));
  }, []);

  // Load a repo entry back into the editor for re-export
  const loadFromRepo = useCallback((entry) => {
    setSelectedModule(entry.module);
    setSelectedProcess(entry.process);
    setSelectedAudiences(entry.audiences);
    setDetailLevel(entry.detailLevel);
    setGeneratedContent(entry.content);
    setPreviewHtml(entry.previewHtml);
    setActiveTab("preview");
  }, []);

  const handleLogoUpload = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target.result;
      // Get image dimensions
      const img = new Image();
      img.onload = async () => {
        setBrand((b) => ({ ...b, logoDataUrl: dataUrl, logoFileName: file.name, logoWidth: img.width, logoHeight: img.height }));
        setExtractingColors(true);
        try {
          const colors = await extractColorsFromImage(dataUrl);
          setBrand((b) => ({ ...b, primaryColor: colors.primary, secondaryColor: colors.secondary, accentColor: colors.accent }));
        } catch (err) {
          console.error("Color extraction failed:", err);
        } finally {
          setExtractingColors(false);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }, []);

  const removeLogo = useCallback(() => {
    setBrand((b) => ({ ...b, logoDataUrl: null, logoFileName: "", logoWidth: 0, logoHeight: 0 }));
    if (logoInputRef.current) logoInputRef.current.value = "";
  }, []);

  // Parse uploaded spreadsheets - use Papaparse for CSV, manual parse for XLSX
  const handleBpFileUpload = useCallback(async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBpFileName(file.name);

    try {
      if (file.name.endsWith(".csv")) {
        const text = await file.text();
        setBpImportRaw(text.substring(0, 5000));
        setBpImportData({ csv: text });
      } else if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
        // For XLSX, use basic manual parser
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        // Try to detect if it's a valid ZIP (XLSX = ZIP)
        if (bytes[0] === 0x50 && bytes[1] === 0x4B) {
          // It's a ZIP/XLSX - extract shared strings and sheet data
          const result = await parseXlsxBasic(ab);
          setBpImportData({ xlsx: result.data });
          setBpImportRaw(result.summary);
        } else {
          setBpImportRaw("File does not appear to be a valid .xlsx file. Try exporting as .csv from Workday instead.");
        }
      }
    } catch (err) {
      setBpImportRaw(`Error reading file: ${err.message}\n\nTip: Try exporting as .csv from Workday for best compatibility.`);
    }
  }, []);

  // Basic XLSX parser using JSZip-like manual ZIP reading
  async function parseXlsxBasic(arrayBuffer) {
    try {
      // Use the blob approach to extract XML from the XLSX zip
      const blob = new Blob([arrayBuffer], { type: "application/zip" });
      // We'll parse using a very lightweight approach: read the file as text patterns
      const textDecoder = new TextDecoder();
      const fullText = textDecoder.decode(new Uint8Array(arrayBuffer));

      // Extract readable content between XML tags - look for cell values
      const values = [];
      const regex = /<v>([^<]*)<\/v>/g;
      const stringRegex = /<t[^>]*>([^<]*)<\/t>/g;
      let match;
      const strings = [];
      while ((match = stringRegex.exec(fullText)) !== null) {
        strings.push(match[1]);
      }

      // Build a summary from shared strings (which contain the readable text)
      const summary = strings.length > 0
        ? `Parsed ${strings.length} text values from XLSX.\n\nContent preview:\n${strings.slice(0, 50).join(" | ")}`
        : "XLSX parsed but no text content found. Try exporting as .csv for better results.";

      return { data: strings, summary };
    } catch (e) {
      return { data: [], summary: `XLSX parse error: ${e.message}. Try exporting as .csv from Workday.` };
    }
  }

  const generateContent = useCallback(async () => {
    setGenerating(true);
    setGeneratedContent(null);

    const bpContext = bpImportData
      ? `\n\nIMPORTANT - CLIENT-SPECIFIC BUSINESS PROCESS DEFINITION (from their Workday BP export):\n${bpImportRaw.substring(0, 3000)}\n\nUse this BP definition to accurately reflect the client's specific approval steps, routing, conditions, security roles, and custom steps. The job aid must match THEIR configuration, not a generic Workday process.`
      : "";

    const configCtx = configContext
      ? `\n\nADDITIONAL CONFIGURATION CONTEXT FROM CONSULTANT:\n${configContext}`
      : "";

    const audienceStr = selectedAudiences.join(", ");
    const detailLevelInfo = DETAIL_LEVELS.find((d) => d.id === detailLevel);
    const stepCount = detailLevel === "quick" ? "3-5" : detailLevel === "standard" ? "5-8" : "8-12";

    // Build example context (used in both modes)
    let exampleCtx = "";
    if (template.examples.length > 0) {
      const exParts = template.examples.map((ex, i) => {
        let part = `\n--- REFERENCE EXAMPLE ${i + 1}: ${ex.fileName} ---\n${ex.content.substring(0, 2500)}`;
        if (ex.annotations) part += `\n\nCONSULTANT NOTES — WHAT TO REPLICATE: ${ex.annotations}`;
        return part;
      });
      let total = 0;
      const included = [];
      for (const part of exParts) {
        if (total + part.length > 5000) break;
        included.push(part);
        total += part.length;
      }
      if (included.length > 0) {
        exampleCtx = `\n\nREFERENCE EXAMPLES — MATCH THIS LEVEL OF DETAIL:\n${included.join("\n")}\n--- END EXAMPLES ---\nYour output must be indistinguishable in quality, tone, and detail from these examples.`;
      }
    }

    // ─── DETERMINE GENERATION MODE ───
    const hasUploadedTemplate = engagementType === "existing" && template._rawTemplateHtml;

    try {
      let prompt;

      // Both modes produce JSON — but existing engagement mode adapts content to match template
      const fieldGuidance = detailLevel === "quick"
        ? "Do NOT include fields arrays — keep it brief."
        : detailLevel === "standard"
        ? "Include fields arrays only for the 2-3 most complex steps (max 3-4 fields each)."
        : "Include fields arrays for steps that involve data entry (max 4-5 fields each).";
      const screenshotGuidance = detailLevel === "quick"
        ? "Include screenshotCaptureGuide with 2-3 entries max."
        : "Include screenshotCaptureGuide with one entry per step.";

      let templateCtx = "";
      if (hasUploadedTemplate && template.customInstructions) {
        templateCtx = `\n\nEXISTING CLIENT TEMPLATE CONTENT (match the tone, section order, detail level, and vocabulary of this approved document):\n${template.customInstructions.substring(0, 3000)}\n\nYou MUST match the tone, vocabulary, and detail granularity of the content above.`;
      } else if (template.customInstructions && !hasUploadedTemplate) {
        templateCtx = `\n\n=== FORMATTING INSTRUCTIONS ===\n${template.customInstructions.substring(0, 4000)}\nYou MUST follow these formatting, tone, and structural guidelines exactly.\n=== END FORMATTING INSTRUCTIONS ===`;
      }

      prompt = `You are an expert Workday implementation consultant. Generate a job aid as a single JSON object.

MODULE: ${selectedModule}
PROCESS: ${selectedProcess}
TARGET AUDIENCE: ${audienceStr}
DETAIL LEVEL: ${detailLevelInfo.label}
CLIENT: ${brand.clientName || "Client"}
${bpContext}${configCtx}${templateCtx}${exampleCtx}

CRITICAL RULES:
- Respond with ONLY valid JSON. No markdown, no backticks, no preamble, no trailing text.
- Generate exactly ${stepCount} steps. Each step must be concise but actionable.
- ${fieldGuidance}
- ${screenshotGuidance}
- Keep ALL string values under 300 characters to avoid truncation.
- For substeps, use max 3 per step. For conditionalPaths, use max 2 per step.
- For troubleshooting, include exactly 2-3 items.
- Omit any optional field that would be null or empty — do not include empty arrays or null values.

JSON structure:
{
  "title": "string",
  "subtitle": "string",
  "version": "1.0",
  "lastUpdated": "February 2026",
  "overview": "string (2-3 sentences)",
  "prerequisites": ["string"],
  "navigation": "Menu > Path > Action",
  "steps": [{
    "stepNumber": 1,
    "title": "string",
    "instruction": "string",
    "screenshotCaption": "string",
    "substeps": ["string"],
    "tip": "string",
    "fields": [{"fieldName":"string","description":"string","required":true,"notes":"string"}],
    "conditionalPaths": [{"condition":"string","instruction":"string"}]
  }],
  "postProcessSteps": ["string"],
  "troubleshooting": [{"issue":"string","solution":"string"}],
  "relatedProcesses": ["string"],
  "screenshotCaptureGuide": [{"order":1,"screen":"string","whatToCapture":"string","annotations":"string","fileName":"string"}]
}

Be specific with Workday navigation paths and field names.${bpImportData ? " Align all steps to the client's BP definition." : ""}`;

      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { "x-api-key": apiKey } : {}),
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 8000,
          messages: [{ role: "user", content: prompt }],
        }),
      });

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error.message || "API returned an error");
      }

      const text = data.content?.map((i) => i.text || "").join("") || "";
      let clean = text.replace(/```json|```/g, "").trim();
      let parsed;
      try {
        parsed = JSON.parse(clean);
      } catch (parseErr) {
        console.warn("Direct JSON parse failed, attempting repair...", parseErr.message);
        parsed = repairTruncatedJson(clean);
      }

      if (!parsed || !parsed.title) {
        throw new Error("Generated content was incomplete. Please try again — shorter detail levels are more reliable.");
      }

      // Tag with template mode so preview/export know which renderer to use
      if (hasUploadedTemplate) {
        parsed._useClientTemplate = true;
      }

      setGeneratedContent(parsed);

      if (hasUploadedTemplate) {
        // Build preview and export using the client's actual template HTML
        buildTemplatePreview(parsed);
      } else {
        buildPreview(parsed);
      }

      if (engagementType === "new" && template.status === "draft") {
        setTemplate((t) => ({ ...t, status: "iterating" }));
      }
      setActiveTab("preview");
    } catch (err) {
      console.error("Generation error:", err);
      setGeneratedContent({ error: err.message });
    } finally {
      setGenerating(false);
    }
  }, [selectedModule, selectedProcess, selectedAudiences, detailLevel, brand, bpImportData, bpImportRaw, configContext, template, engagementType, templatePageSetup]);

  // Repair truncated JSON by closing open structures
  function repairTruncatedJson(str) {
    // Strip any trailing incomplete key-value or string
    // Find the last valid structural character
    let s = str;

    // Remove trailing incomplete string (anything after the last complete value)
    // Strategy: progressively trim from end until we can close brackets/braces to form valid JSON
    const closers = { "{": "}", "[": "]" };
    const openers = new Set(["{", "["]);
    const closerSet = new Set(["}", "]"]);

    // First, try to find a good truncation point — last complete value
    let lastGoodIndex = s.length - 1;
    while (lastGoodIndex > 0) {
      const ch = s[lastGoodIndex];
      if (ch === "," || ch === "}" || ch === "]" || ch === '"' || ch === "e" || ch === "l") {
        break;
      }
      lastGoodIndex--;
    }

    // Trim to last comma, closing bracket, or end of string value and remove trailing comma
    s = s.substring(0, lastGoodIndex + 1).replace(/,\s*$/, "");

    // If we're inside an unterminated string, close it
    let inString = false;
    let escaped = false;
    for (let i = 0; i < s.length; i++) {
      if (escaped) { escaped = false; continue; }
      if (s[i] === "\\") { escaped = true; continue; }
      if (s[i] === '"') inString = !inString;
    }
    if (inString) {
      s += '"';
    }

    // Remove any trailing :", or "key": that's incomplete
    s = s.replace(/,\s*"[^"]*"\s*:\s*$/, "");
    s = s.replace(/,\s*"[^"]*"\s*$/, "");
    s = s.replace(/,\s*$/, "");

    // Count unclosed brackets/braces and close them
    const stack = [];
    inString = false;
    escaped = false;
    for (let i = 0; i < s.length; i++) {
      if (escaped) { escaped = false; continue; }
      if (s[i] === "\\") { escaped = true; continue; }
      if (s[i] === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (openers.has(s[i])) stack.push(closers[s[i]]);
      else if (closerSet.has(s[i])) stack.pop();
    }

    // Close everything that's still open
    while (stack.length > 0) {
      s += stack.pop();
    }

    try {
      return JSON.parse(s);
    } catch (e) {
      console.error("JSON repair failed:", e.message);
      return null;
    }
  }

  const buildPreview = (content) => {
    if (!content || content.error) return;
    const pc = brand.primaryColor;
    const sc = brand.secondaryColor;
    const ac = brand.accentColor;
    const lightPrimary = `#${lightenColor(pc, 0.88)}`;
    const lightAccent = `#${lightenColor(ac, 0.88)}`;

    let html = `<div style="font-family:${brand.fontBody},Calibri,sans-serif;max-width:800px;margin:0 auto;color:#333;">`;

    // Header bar
    html += `<div style="background:${pc};padding:20px 28px;color:white;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:11px;letter-spacing:2px;opacity:0.7;margin-bottom:4px;">${(brand.clientName || "CLIENT").toUpperCase()} | WORKDAY JOB AID</div>
        <div style="font-size:22px;font-weight:700;font-family:${brand.fontHeading},Calibri,sans-serif;">${content.title}</div>
        <div style="font-size:13px;opacity:0.8;margin-top:4px;">${content.subtitle || ""}</div>
      </div>
      <div style="display:flex;align-items:center;gap:16px;">
        ${brand.logoDataUrl ? `<div style="background:white;border-radius:4px;padding:6px 10px;display:flex;align-items:center;"><img src="${brand.logoDataUrl}" alt="Logo" style="max-height:40px;max-width:100px;object-fit:contain;" /></div>` : ""}
        <div style="text-align:right;font-size:11px;opacity:0.7;">
          <div>${brand.documentPrefix}-${String(Math.floor(Math.random() * 999)).padStart(3, "0")}</div>
          <div>v${content.version} | ${content.lastUpdated}</div>
        </div>
      </div>
    </div>`;

    // Module / Audience bar
    html += `<div style="background:${sc};padding:8px 28px;color:white;font-size:12px;display:flex;justify-content:space-between;">
      <span><strong>Module:</strong> ${selectedModule} &nbsp;|&nbsp; <strong>Process:</strong> ${selectedProcess}</span>
      <span><strong>Audience:</strong> ${selectedAudiences.join(", ")}</span>
    </div>`;

    // Overview
    html += `<div style="padding:20px 28px;">
      <div style="background:${lightPrimary};border-left:4px solid ${pc};padding:14px 18px;margin-bottom:20px;border-radius:0 6px 6px 0;">
        <div style="font-weight:700;font-size:14px;color:${pc};margin-bottom:6px;">Overview</div>
        <div style="font-size:13px;line-height:1.6;">${content.overview}</div>
      </div>`;

    // Prerequisites
    if (content.prerequisites?.length) {
      html += `<div style="margin-bottom:20px;">
        <div style="font-weight:700;font-size:14px;color:${pc};margin-bottom:8px;">Prerequisites</div>
        <ul style="margin:0;padding-left:20px;">
          ${content.prerequisites.map((p) => `<li style="font-size:13px;margin-bottom:4px;line-height:1.5;">${p}</li>`).join("")}
        </ul>
      </div>`;
    }

    // Navigation
    if (content.navigation) {
      html += `<div style="background:#f0f4f8;padding:10px 16px;border-radius:6px;margin-bottom:20px;font-size:13px;">
        <strong style="color:${pc};">Navigation:</strong> <code style="background:#e2e8f0;padding:2px 6px;border-radius:3px;font-size:12px;">${content.navigation}</code>
      </div>`;
    }

    // Steps
    html += `<div style="font-weight:700;font-size:16px;color:${pc};margin-bottom:14px;border-bottom:2px solid ${pc};padding-bottom:6px;">Step-by-Step Instructions</div>`;

    (content.steps || []).forEach((step) => {
      html += `<div style="margin-bottom:20px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">`;

      // Step header
      html += `<div style="background:${pc};color:white;padding:10px 16px;display:flex;align-items:center;gap:12px;">
        <div style="background:white;color:${pc};width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;flex-shrink:0;">${step.stepNumber}</div>
        <div style="font-weight:600;font-size:14px;">${step.title}</div>
      </div>`;

      // Step body
      html += `<div style="padding:14px 16px;">`;
      html += `<div style="font-size:13px;line-height:1.7;margin-bottom:10px;">${step.instruction}</div>`;

      // Substeps
      if (step.substeps?.length) {
        html += `<div style="margin:10px 0 10px 16px;">`;
        step.substeps.forEach((ss, si) => {
          html += `<div style="font-size:12px;line-height:1.6;margin-bottom:4px;padding-left:16px;border-left:2px solid ${ac};">${String.fromCharCode(97 + si)}. ${ss}</div>`;
        });
        html += `</div>`;
      }

      // Fields table
      if (step.fields?.length) {
        html += `<table style="width:100%;border-collapse:collapse;margin:10px 0;font-size:12px;">
          <tr style="background:${lightAccent};">
            <th style="padding:8px 10px;text-align:left;border:1px solid #d0d5dd;color:${pc};font-weight:700;">Field</th>
            <th style="padding:8px 10px;text-align:left;border:1px solid #d0d5dd;color:${pc};font-weight:700;">Action/Value</th>
            <th style="padding:8px 10px;text-align:center;border:1px solid #d0d5dd;color:${pc};font-weight:700;width:60px;">Req?</th>
            <th style="padding:8px 10px;text-align:left;border:1px solid #d0d5dd;color:${pc};font-weight:700;">Notes</th>
          </tr>
          ${step.fields.map((f) => `<tr>
            <td style="padding:6px 10px;border:1px solid #e2e8f0;font-weight:600;">${f.fieldName}</td>
            <td style="padding:6px 10px;border:1px solid #e2e8f0;">${f.description}</td>
            <td style="padding:6px 10px;border:1px solid #e2e8f0;text-align:center;">${f.required ? "Yes" : "No"}</td>
            <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:11px;color:#666;">${f.notes || "-"}</td>
          </tr>`).join("")}
        </table>`;
      }

      // Screenshot placeholder
      if (step.screenshotCaption) {
        html += `<div style="border:2px dashed ${ac};border-radius:8px;padding:24px 16px;text-align:center;margin:12px 0;background:${lightAccent};">
          <div style="font-size:24px;margin-bottom:6px;opacity:0.4;">📸</div>
          <div style="font-size:11px;color:${pc};font-weight:600;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Screenshot Placeholder</div>
          <div style="font-size:12px;color:#555;line-height:1.5;">${step.screenshotCaption}</div>
        </div>`;
      }

      // Tip
      if (step.tip) {
        html += `<div style="background:#fef9ee;border-left:4px solid ${sc};padding:10px 14px;margin-top:10px;border-radius:0 6px 6px 0;font-size:12px;">
          <strong style="color:${sc};">💡 Tip:</strong> ${step.tip}
        </div>`;
      }

      // Conditional paths
      if (step.conditionalPaths?.length) {
        step.conditionalPaths.forEach((cp) => {
          html += `<div style="background:#f0f4ff;border-left:4px solid ${ac};padding:10px 14px;margin-top:8px;border-radius:0 6px 6px 0;font-size:12px;">
            <strong style="color:${ac};">↳ ${cp.condition}:</strong> ${cp.instruction}
          </div>`;
        });
      }

      html += `</div></div>`;
    });

    // Post-process
    if (content.postProcessSteps?.length) {
      html += `<div style="margin-top:20px;background:${lightPrimary};border-radius:8px;padding:16px;">
        <div style="font-weight:700;font-size:14px;color:${pc};margin-bottom:8px;">What Happens Next</div>
        <ul style="margin:0;padding-left:18px;">
          ${content.postProcessSteps.map((s) => `<li style="font-size:12px;margin-bottom:4px;line-height:1.5;">${s}</li>`).join("")}
        </ul>
      </div>`;
    }

    // Troubleshooting
    if (content.troubleshooting?.length) {
      html += `<div style="margin-top:20px;">
        <div style="font-weight:700;font-size:14px;color:${pc};margin-bottom:10px;">Troubleshooting</div>
        ${content.troubleshooting.map((t) => `<div style="margin-bottom:8px;padding:10px 14px;background:#fef9ee;border-radius:6px;font-size:12px;">
          <div style="font-weight:600;color:#92400e;">Issue: ${t.issue}</div>
          <div style="color:#555;margin-top:4px;">Solution: ${t.solution}</div>
        </div>`).join("")}
      </div>`;
    }

    // Footer
    html += `<div style="margin-top:24px;padding:12px 0;border-top:2px solid ${pc};font-size:10px;color:#888;text-align:center;">
      ${brand.confidentialityText}<br/>
      ${brand.clientName || "Client"} | Workday Job Aid | ${content.title}
    </div>`;

    html += `</div></div>`;
    setPreviewHtml(html);
  };

  // Build preview using the client's ACTUAL template styles + AI-generated content
  const buildTemplatePreview = (content) => {
    if (!content || content.error) return;

    // Use user-confirmed colors and fonts — these take priority over auto-detected
    const tColors = template._templateColors || [];
    const tFonts = template._templateFonts || [];
    const primaryFont = tFonts[0] || "Calibri";
    const headingColor = templatePageSetup.headingColor || tColors[0] || "#003366";
    const accentColor = templatePageSetup.accentColor || tColors[1] || "#0070C0";
    const bgTint = templatePageSetup.bgColor || tColors[2] || "#F0F4F8";
    const secondaryColor = tColors[1] || "#555";
    const isLandscape = templatePageSetup.orientation === "landscape";

    // Build the content body HTML using the template's visual language
    let bodyHtml = "";

    // Title
    bodyHtml += `<h1 style="color:${headingColor};font-family:${primaryFont},sans-serif;font-size:20pt;margin:0 0 6px;">${content.title}</h1>`;
    if (content.subtitle) {
      bodyHtml += `<p style="color:${secondaryColor};font-size:11pt;margin:0 0 16px;">${content.subtitle}</p>`;
    }

    // Meta info
    bodyHtml += `<p style="font-size:10pt;color:#555;margin:0 0 4px;">Module: ${selectedModule} &nbsp;|&nbsp; Audience: ${selectedAudiences.join(", ")} &nbsp;|&nbsp; v${content.version} &nbsp;|&nbsp; ${content.lastUpdated}</p>`;

    // Overview
    if (content.overview) {
      bodyHtml += `<div style="margin:16px 0;padding:12px 16px;background:#f0f4f8;border-left:4px solid ${headingColor};font-size:10.5pt;line-height:1.6;">${content.overview}</div>`;
    }

    // Prerequisites
    if (content.prerequisites?.length) {
      bodyHtml += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;margin:16px 0 8px;">Prerequisites</h2>`;
      bodyHtml += `<ul style="font-size:10.5pt;margin:0 0 12px;padding-left:24px;">${content.prerequisites.map(p => `<li style="margin-bottom:4px;">${p}</li>`).join("")}</ul>`;
    }

    // Navigation
    if (content.navigation) {
      bodyHtml += `<p style="font-size:10.5pt;margin:0 0 16px;"><strong style="color:${headingColor};">Navigation:</strong> ${content.navigation}</p>`;
    }

    // Steps
    if (content.steps?.length) {
      bodyHtml += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;margin:16px 0 12px;">Procedure</h2>`;
      content.steps.forEach((step) => {
        bodyHtml += `<div style="margin-bottom:16px;">`;
        bodyHtml += `<h3 style="color:${headingColor};font-size:11.5pt;margin:0 0 4px;">Step ${step.stepNumber}: ${step.title}</h3>`;
        bodyHtml += `<p style="font-size:10.5pt;line-height:1.6;margin:4px 0;">${step.instruction}</p>`;

        // Substeps
        if (step.substeps?.length) {
          bodyHtml += `<ol style="font-size:10pt;margin:6px 0 6px 20px;padding-left:0;" type="a">${step.substeps.map(ss => `<li style="margin-bottom:3px;">${ss}</li>`).join("")}</ol>`;
        }

        // Fields table
        if (step.fields?.length) {
          bodyHtml += `<table style="width:100%;border-collapse:collapse;margin:8px 0;font-size:10pt;">
            <tr style="background:${headingColor};color:white;"><th style="padding:6px 10px;text-align:left;border:1px solid #ccc;">Field</th><th style="padding:6px 10px;text-align:left;border:1px solid #ccc;">Action/Value</th><th style="padding:6px 10px;text-align:center;border:1px solid #ccc;width:50px;">Req?</th><th style="padding:6px 10px;text-align:left;border:1px solid #ccc;">Notes</th></tr>
            ${step.fields.map(f => `<tr><td style="padding:5px 10px;border:1px solid #ddd;font-weight:600;">${f.fieldName}</td><td style="padding:5px 10px;border:1px solid #ddd;">${f.description}</td><td style="padding:5px 10px;border:1px solid #ddd;text-align:center;">${f.required ? "Yes" : "No"}</td><td style="padding:5px 10px;border:1px solid #ddd;font-size:9pt;color:#666;">${f.notes || "-"}</td></tr>`).join("")}
          </table>`;
        }

        // Screenshot placeholder
        if (step.screenshotCaption) {
          bodyHtml += `<div style="border:2px dashed ${secondaryColor};padding:20px 16px;text-align:center;margin:8px 0;background:#f9f9f9;font-size:10pt;color:${secondaryColor};"><em>[Screenshot: ${step.screenshotCaption}]</em></div>`;
        }

        // Tip
        if (step.tip) {
          bodyHtml += `<div style="background:#fef9ee;border-left:4px solid #f59e0b;padding:8px 12px;margin:8px 0;font-size:10pt;"><strong>Tip:</strong> ${step.tip}</div>`;
        }

        // Conditional paths
        if (step.conditionalPaths?.length) {
          step.conditionalPaths.forEach(cp => {
            bodyHtml += `<div style="background:#f0f4ff;border-left:4px solid ${headingColor};padding:8px 12px;margin:6px 0;font-size:10pt;"><strong>If ${cp.condition}:</strong> ${cp.instruction}</div>`;
          });
        }

        bodyHtml += `</div>`;
      });
    }

    // Post-process
    if (content.postProcessSteps?.length) {
      bodyHtml += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;margin:16px 0 8px;">What Happens Next</h2>`;
      bodyHtml += `<ul style="font-size:10.5pt;margin:0 0 12px;padding-left:24px;">${content.postProcessSteps.map(s => `<li style="margin-bottom:4px;">${s}</li>`).join("")}</ul>`;
    }

    // Troubleshooting
    if (content.troubleshooting?.length) {
      bodyHtml += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;margin:16px 0 8px;">Troubleshooting</h2>`;
      content.troubleshooting.forEach(t => {
        bodyHtml += `<div style="margin-bottom:8px;font-size:10.5pt;"><strong style="color:#92400e;">Issue:</strong> ${t.issue}<br/><strong style="color:#065f46;">Solution:</strong> ${t.solution}</div>`;
      });
    }

    // Footer
    bodyHtml += `<div style="margin-top:24px;padding:8px 0;border-top:2px solid ${headingColor};font-size:8pt;color:#888;text-align:center;">${brand.confidentialityText}</div>`;

    // Wrap in a preview container that shows the template's orientation and style
    const previewWrapper = `<div style="font-family:${primaryFont},Calibri,sans-serif;color:#333;max-width:${isLandscape ? "1100px" : "800px"};margin:0 auto;padding:24px;${isLandscape ? "min-width:900px;" : ""}">
      ${isLandscape ? `<div style="background:#e0e7ff;padding:6px 12px;border-radius:4px 4px 0 0;font-size:10px;color:#4338ca;text-align:center;letter-spacing:1px;font-weight:600;">LANDSCAPE ORIENTATION — MATCHES CLIENT TEMPLATE</div>` : ""}
      ${template._templateHeader ? `<div style="background:#f8f9fa;border-bottom:2px solid ${headingColor};padding:12px 16px;margin-bottom:16px;">${template._templateHeader.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim() || `${brand.clientName || "Client"} — Page Header`}</div>` : ""}
      ${bodyHtml}
    </div>`;

    setPreviewHtml(previewWrapper);
  };

  // Export to .docx using Word-compatible HTML (MHTML format) — no external dependencies needed
  const exportDocx = useCallback(async () => {
    if (!generatedContent || generatedContent.error) return;
    setExportingDocx(true);

    try {
      // ─── CLIENT TEMPLATE MODE: Inject content into the client's actual .doc HTML ───
      if (generatedContent._useClientTemplate && template._rawTemplateHtml) {
        const content = generatedContent;
        const rawTemplate = template._rawTemplateHtml;

        // Extract the template's <head> and structure
        const headMatch = rawTemplate.match(/<head[^>]*>[\s\S]*?<\/head>/i);
        const htmlTagMatch = rawTemplate.match(/<html[^>]*>/i);
        const bodyTagMatch = rawTemplate.match(/<body[^>]*>/i);

        const htmlTag = htmlTagMatch ? htmlTagMatch[0] : '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">';
        const headBlock = headMatch ? headMatch[0] : "<head><meta charset='utf-8'></head>";
        const bodyTag = bodyTagMatch ? bodyTagMatch[0] : "<body>";

        // Extract template header/footer if present
        const headerDiv = template._templateHeader || "";
        const footerDiv = template._templateFooter || "";

        // Detect primary color from template — use user-confirmed colors first
        const tColors = template._templateColors || [];
        const headingColor = templatePageSetup.headingColor || tColors[0] || "#003366";
        const tFonts = template._templateFonts || [];
        const primaryFont = tFonts[0] || "Calibri";

        // Ensure the head block has proper @page rules for print layout
        let finalHead = headBlock;
        // If the template head doesn't include @page or mso-page-orientation, inject our own
        if (!finalHead.includes("@page") || !finalHead.includes("mso-page-orientation")) {
          const pgW = templatePageSetup.orientation === "landscape" ? "11in" : "8.5in";
          const pgH = templatePageSetup.orientation === "landscape" ? "8.5in" : "11in";
          const pageStyle = `<style>
            @page Section1 {
              size: ${pgW} ${pgH};
              margin: ${templatePageSetup.marginTop}in ${templatePageSetup.marginRight}in ${templatePageSetup.marginBottom}in ${templatePageSetup.marginLeft}in;
              mso-page-orientation: ${templatePageSetup.orientation};
              mso-header-margin: 0.3in;
              mso-footer-margin: 0.3in;
            }
            div.Section1 { page: Section1; }
          </style>`;
          // Inject before </head>
          if (finalHead.includes("</head>")) {
            finalHead = finalHead.replace("</head>", pageStyle + "\n</head>");
          } else {
            finalHead = finalHead + pageStyle;
          }
        }

        // Build the new body content (using the template's style classes)
        let newBody = "";

        if (headerDiv) newBody += headerDiv + "\n";

        newBody += `<div class="Section1" style="font-family:${primaryFont},Calibri,sans-serif;">`;
        newBody += `<h1 style="color:${headingColor};font-size:20pt;">${content.title}</h1>`;
        if (content.subtitle) newBody += `<p style="color:#666;font-size:11pt;">${content.subtitle}</p>`;
        newBody += `<p style="font-size:10pt;color:#555;">Module: ${selectedModule} | Audience: ${selectedAudiences.join(", ")} | v${content.version} | ${content.lastUpdated}</p>`;

        if (content.overview) {
          newBody += `<div style="margin:12px 0;padding:10px 14px;background:#f0f4f8;border-left:4px solid ${headingColor};font-size:10.5pt;">${content.overview}</div>`;
        }

        if (content.prerequisites?.length) {
          newBody += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;">Prerequisites</h2>`;
          newBody += `<ul style="font-size:10.5pt;">${content.prerequisites.map(p => `<li>${p}</li>`).join("")}</ul>`;
        }

        if (content.navigation) {
          newBody += `<p style="font-size:10.5pt;"><strong style="color:${headingColor};">Navigation:</strong> ${content.navigation}</p>`;
        }

        if (content.steps?.length) {
          newBody += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;">Procedure</h2>`;
          content.steps.forEach(step => {
            newBody += `<h3 style="color:${headingColor};font-size:11.5pt;">Step ${step.stepNumber}: ${step.title}</h3>`;
            newBody += `<p style="font-size:10.5pt;line-height:1.5;">${step.instruction}</p>`;
            if (step.substeps?.length) {
              newBody += `<ol type="a" style="font-size:10pt;">${step.substeps.map(ss => `<li>${ss}</li>`).join("")}</ol>`;
            }
            if (step.fields?.length) {
              newBody += `<table border="1" cellpadding="5" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:10pt;">
                <tr style="background:${headingColor};color:white;"><th>Field</th><th>Action/Value</th><th>Required</th><th>Notes</th></tr>
                ${step.fields.map(f => `<tr><td><b>${f.fieldName}</b></td><td>${f.description}</td><td style="text-align:center;">${f.required ? "Yes" : "No"}</td><td>${f.notes || "-"}</td></tr>`).join("")}
              </table>`;
            }
            if (step.screenshotCaption) {
              newBody += `<div style="border:2px dashed #999;padding:20px;text-align:center;margin:8px 0;"><i>[Screenshot: ${step.screenshotCaption}]</i></div>`;
            }
            if (step.tip) {
              newBody += `<div style="background:#fef9ee;border-left:4px solid #f59e0b;padding:8px 12px;margin:8px 0;font-size:10pt;"><b>Tip:</b> ${step.tip}</div>`;
            }
            if (step.conditionalPaths?.length) {
              step.conditionalPaths.forEach(cp => {
                newBody += `<div style="background:#f0f4ff;border-left:4px solid ${headingColor};padding:8px 12px;margin:6px 0;font-size:10pt;"><b>If ${cp.condition}:</b> ${cp.instruction}</div>`;
              });
            }
          });
        }

        if (content.postProcessSteps?.length) {
          newBody += `<h2 style="color:${headingColor};font-size:13pt;border-bottom:1px solid ${headingColor};padding-bottom:4px;">What Happens Next</h2>`;
          newBody += `<ul style="font-size:10.5pt;">${content.postProcessSteps.map(s => `<li>${s}</li>`).join("")}</ul>`;
        }

        if (content.troubleshooting?.length) {
          newBody += `<h2 style="color:${headingColor};font-size:13pt;">Troubleshooting</h2>`;
          content.troubleshooting.forEach(t => {
            newBody += `<p style="font-size:10.5pt;"><b>Issue:</b> ${t.issue}<br/><b>Solution:</b> ${t.solution}</p>`;
          });
        }

        newBody += `<p style="font-size:8pt;color:#888;text-align:center;border-top:1px solid #ccc;padding-top:8px;margin-top:20px;">${brand.confidentialityText}</p>`;
        newBody += `</div>`;

        if (footerDiv) newBody += footerDiv;

        // Reassemble: client's HTML tag + client's head (with ALL their styles/page setup) + new body
        const finalDoc = `${htmlTag}\n${finalHead}\n${bodyTag}\n${newBody}\n</body>\n</html>`;

        const blob = new Blob(['\ufeff', finalDoc], { type: "application/msword" });
        const fileName = `${brand.documentPrefix}-${selectedProcess.replace(/[^a-zA-Z0-9]/g, "_")}-${selectedAudiences[0] || "Guide"}.doc`;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportingDocx(false);
        return;
      }

      // ─── DEFAULT MODE: Build Word-compatible HTML from structured content ───
      const content = generatedContent;
      const pc = brand.primaryColor;
      const sc = brand.secondaryColor;
      const ac = brand.accentColor;
      const lightPc = `#${lightenColor(pc, 0.88)}`;
      const lightAc = `#${lightenColor(ac, 0.88)}`;

      // Build Word-compatible HTML with full styling
      let doc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8">
<style>
  @page { size: 8.5in 11in; margin: 0.75in 1in 0.75in 1in; }
  @page Section1 { mso-header-margin: 0.5in; mso-footer-margin: 0.5in; mso-header: h1; mso-footer: f1; }
  div.Section1 { page: Section1; }
  body { font-family: ${brand.fontBody}, Calibri, sans-serif; font-size: 11pt; color: #333333; line-height: 1.5; }
  h1 { font-family: ${brand.fontHeading}, Calibri, sans-serif; }
  table { border-collapse: collapse; }
  .header-bar { background: ${pc}; color: white; padding: 14px 20px; }
  .meta-bar { background: ${sc}; color: white; padding: 6px 20px; font-size: 10pt; }
  .overview-box { background: ${lightPc}; border-left: 4px solid ${pc}; padding: 10px 16px; margin: 16px 0; }
  .nav-box { background: #f0f4f8; padding: 8px 14px; margin: 12px 0; font-size: 10pt; }
  .step-header { background: ${pc}; color: white; padding: 8px 14px; font-weight: bold; font-size: 11pt; }
  .step-body { padding: 10px 14px; border: 1px solid #e2e8f0; border-top: none; margin-bottom: 14px; }
  .screenshot-box { border: 2px dashed ${ac}; background: ${lightAc}; padding: 18px 14px; text-align: center; margin: 10px 0; }
  .tip-box { background: #fef9ee; border-left: 4px solid ${sc}; padding: 8px 14px; margin: 8px 0; font-size: 10pt; }
  .condition-box { background: #f0f4ff; border-left: 4px solid ${ac}; padding: 8px 14px; margin: 8px 0; font-size: 10pt; }
  .field-table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 10pt; }
  .field-table th { background: ${lightAc}; color: ${pc}; border: 1px solid #d0d5dd; padding: 6px 10px; text-align: left; font-weight: bold; }
  .field-table td { border: 1px solid #e2e8f0; padding: 5px 10px; }
  .section-header { font-size: 14pt; font-weight: bold; color: ${pc}; border-bottom: 2px solid ${pc}; padding-bottom: 4px; margin-top: 20px; margin-bottom: 12px; }
  .footer-bar { border-top: 2px solid ${pc}; padding-top: 8px; margin-top: 24px; font-size: 8pt; color: #888; text-align: center; }
  .troubleshoot { background: #fef9ee; padding: 8px 12px; margin-bottom: 6px; font-size: 10pt; }
  .substep { padding-left: 20px; border-left: 2px solid ${ac}; margin: 4px 0 4px 18px; font-size: 10pt; color: #444; }
  .post-item { margin: 4px 0 4px 18px; font-size: 10.5pt; }
</style>
</head>
<body>
<div class="Section1">`;

      // Header
      doc += `<table width="100%" cellpadding="0" cellspacing="0"><tr>
        <td class="header-bar" style="width:70%">
          <div style="font-size:9pt;letter-spacing:1.5px;opacity:0.7;">${(brand.clientName || "CLIENT").toUpperCase()} | WORKDAY JOB AID</div>
          <div style="font-size:20pt;font-weight:bold;font-family:${brand.fontHeading},Calibri;margin-top:4px;">${content.title}</div>
          <div style="font-size:10pt;opacity:0.8;margin-top:3px;">${content.subtitle || ""}</div>
        </td>
        <td class="header-bar" style="text-align:right;vertical-align:middle;">
          ${brand.logoDataUrl ? `<img src="${brand.logoDataUrl}" style="max-height:45px;max-width:100px;" />` : ""}
          <div style="font-size:8pt;opacity:0.7;margin-top:4px;">${brand.documentPrefix}-${String(Math.floor(Math.random() * 999)).padStart(3, "0")}<br/>v${content.version} | ${content.lastUpdated}</div>
        </td>
      </tr></table>`;

      // Meta bar
      doc += `<div class="meta-bar"><b>Module:</b> ${selectedModule} &nbsp;|&nbsp; <b>Process:</b> ${selectedProcess} &nbsp;|&nbsp; <b>Audience:</b> ${selectedAudiences.join(", ")}</div>`;

      // Overview
      doc += `<div class="overview-box"><div style="font-weight:bold;color:${pc};margin-bottom:4px;">OVERVIEW</div><div>${content.overview}</div></div>`;

      // Prerequisites
      if (content.prerequisites?.length) {
        doc += `<div style="margin:14px 0;"><div style="font-weight:bold;color:${pc};margin-bottom:6px;">Prerequisites</div><ul style="margin:0;padding-left:20px;">`;
        content.prerequisites.forEach((p) => { doc += `<li style="margin-bottom:3px;">${p}</li>`; });
        doc += `</ul></div>`;
      }

      // Navigation
      if (content.navigation) {
        doc += `<div class="nav-box"><b style="color:${pc};">Navigation Path:</b> <code>${content.navigation}</code></div>`;
      }

      // Steps header
      doc += `<div class="section-header">STEP-BY-STEP INSTRUCTIONS</div>`;

      // Steps
      (content.steps || []).forEach((step) => {
        doc += `<div class="step-header">Step ${step.stepNumber}: ${step.title}</div>`;
        doc += `<div class="step-body">`;
        doc += `<div style="margin-bottom:8px;">${step.instruction}</div>`;

        // Substeps
        if (step.substeps?.length) {
          step.substeps.forEach((ss, si) => {
            doc += `<div class="substep">${String.fromCharCode(97 + si)}. ${ss}</div>`;
          });
        }

        // Fields table
        if (step.fields?.length) {
          doc += `<table class="field-table"><tr><th>Field</th><th>Action/Value</th><th style="width:50px;text-align:center;">Req?</th><th>Notes</th></tr>`;
          step.fields.forEach((f) => {
            doc += `<tr><td style="font-weight:bold;">${f.fieldName}</td><td>${f.description}</td><td style="text-align:center;">${f.required ? "Yes" : "No"}</td><td style="font-size:9pt;color:#666;">${f.notes || "-"}</td></tr>`;
          });
          doc += `</table>`;
        }

        // Screenshot placeholder
        if (step.screenshotCaption) {
          doc += `<div class="screenshot-box"><div style="font-size:9pt;font-weight:bold;color:${ac};letter-spacing:1px;">[ SCREENSHOT PLACEHOLDER ]</div><div style="font-size:9pt;color:#555;margin-top:4px;font-style:italic;">${step.screenshotCaption}</div></div>`;
        }

        // Tip
        if (step.tip) {
          doc += `<div class="tip-box"><b style="color:${sc};">TIP:</b> ${step.tip}</div>`;
        }

        // Conditional paths
        if (step.conditionalPaths?.length) {
          step.conditionalPaths.forEach((cp) => {
            doc += `<div class="condition-box"><b style="color:${ac};">${cp.condition}:</b> ${cp.instruction}</div>`;
          });
        }

        doc += `</div>`;
      });

      // Post-process
      if (content.postProcessSteps?.length) {
        doc += `<br style="page-break-before:always" />`;
        doc += `<div class="section-header">WHAT HAPPENS NEXT</div>`;
        content.postProcessSteps.forEach((s) => {
          doc += `<div class="post-item">&bull; ${s}</div>`;
        });
      }

      // Troubleshooting
      if (content.troubleshooting?.length) {
        doc += `<div class="section-header">TROUBLESHOOTING</div>`;
        content.troubleshooting.forEach((t) => {
          doc += `<div class="troubleshoot"><div style="font-weight:bold;color:#92400e;">Issue: ${t.issue}</div><div style="color:#555;margin-top:3px;">Solution: ${t.solution}</div></div>`;
        });
      }

      // Footer
      doc += `<div class="footer-bar"><em>${brand.confidentialityText}</em><br/>${brand.clientName || "Client"} | Workday Job Aid | ${content.title}</div>`;

      doc += `</div></body></html>`;

      // Create Word-compatible blob and trigger download
      const blob = new Blob(['\ufeff', doc], { type: "application/msword" });
      const fileName = `${brand.documentPrefix}-${selectedProcess.replace(/[^a-zA-Z0-9]/g, "_")}-${selectedAudiences[0] || "Guide"}.doc`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error("Export error:", err);
      alert("Export error: " + err.message);
    } finally {
      setExportingDocx(false);
    }
  }, [generatedContent, brand, selectedModule, selectedProcess, selectedAudiences, template, templatePageSetup]);

  // Reusable examples section renderer
  const renderExamplesSection = () => (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <label style={sty.label}>Reference Examples — Teach the AI Your Standard</label>
        <span style={{ fontSize: 10, color: "#64748b" }}>{template.examples.length} uploaded</span>
      </div>
      <div style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, padding: 16 }}>
        <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.7, marginBottom: 12 }}>
          Upload job aids you've previously created that represent the <strong style={{ color: "#e2e8f0" }}>exact level of detail</strong> you need. The AI will study the step granularity, navigation path formatting, field table depth, tone, and screenshot descriptions — then replicate that standard across every generated job aid.
        </div>

        {/* Upload area */}
        <div
          onClick={() => exampleInputRef.current?.click()}
          style={{
            border: "2px dashed rgba(255,255,255,0.1)", borderRadius: 8, padding: "16px",
            textAlign: "center", cursor: "pointer", marginBottom: template.examples.length > 0 ? 12 : 0,
          }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#8b5cf6")}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)")}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: "#8b5cf6" }}>+ Upload Example Job Aid</div>
          <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>.doc, .docx, .html — upload multiple to give the AI a broader reference set</div>
        </div>
        <input ref={exampleInputRef} type="file" accept=".doc,.docx,.html,.htm,.txt" multiple onChange={handleExampleUpload} style={{ display: "none" }} />

        {/* Uploaded examples list */}
        {template.examples.map((ex) => (
          <div key={ex.id} style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.05)", borderRadius: 8, padding: 12, marginTop: 8 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontSize: 14 }}>📄</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "#e2e8f0" }}>{ex.fileName}</span>
                  <span style={{ fontSize: 10, color: "#475569" }}>{(ex.content.length / 1000).toFixed(1)}k chars parsed</span>
                </div>
                {/* Content preview */}
                <div style={{
                  fontSize: 10, color: "#64748b", fontFamily: "JetBrains Mono",
                  background: "rgba(0,0,0,0.2)", borderRadius: 4, padding: "6px 8px",
                  maxHeight: 60, overflow: "hidden", lineHeight: 1.5, marginBottom: 8,
                }}>
                  {ex.content.substring(0, 200)}...
                </div>
                {/* Annotations input */}
                <textarea
                  style={{ ...sty.textarea, minHeight: 48, fontSize: 11, padding: "8px 10px" }}
                  placeholder="What makes this example good? E.g.: 'Notice how each step starts with the exact menu path in bold. Field tables include validation rules. Tips reference specific business scenarios.' This helps the AI understand WHAT to replicate."
                  value={ex.annotations}
                  onChange={(e) => updateExampleAnnotations(ex.id, e.target.value)}
                />
              </div>
              <button onClick={() => removeExample(ex.id)} style={{
                background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.15)",
                borderRadius: 6, padding: "4px 10px", fontSize: 10, color: "#dc2626",
                cursor: "pointer", fontFamily: "inherit", flexShrink: 0,
              }}>
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const inputComplete = selectedModule && selectedProcess && selectedAudiences.length > 0;

  const sty = {
    label: { fontSize: 12, fontWeight: 600, color: "#94a3b8", marginBottom: 6, display: "block", fontFamily: "JetBrains Mono", letterSpacing: 0.5 },
    input: { width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "10px 14px", color: "#e2e8f0", fontSize: 13, fontFamily: "inherit", outline: "none", boxSizing: "border-box" },
    select: { width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "10px 14px", color: "#e2e8f0", fontSize: 13, fontFamily: "inherit", outline: "none", boxSizing: "border-box" },
    textarea: { width: "100%", background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "10px 14px", color: "#e2e8f0", fontSize: 13, fontFamily: "inherit", outline: "none", minHeight: 100, resize: "vertical", boxSizing: "border-box" },
  };

  return (
    <div style={{ fontFamily: "'Instrument Sans','DM Sans',system-ui,sans-serif", background: "#0b0f1a", color: "#e2e8f0", minHeight: "100vh" }}>
      <link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600;700&family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />

      {/* API Key Bar */}
      {/* API Key Bar — hidden when server has a team-wide key */}
      {!serverHasKey && !apiKey && (
        <div style={{ background: "#1e1b4b", borderBottom: "1px solid #4338ca", padding: "12px 24px" }}>
          <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 12, color: "#a5b4fc", fontWeight: 600, whiteSpace: "nowrap" }}>🔑 Anthropic API Key:</span>
            <input
              type="password"
              placeholder="sk-ant-api03-..."
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                try { sessionStorage.setItem("anthropic_api_key", e.target.value); } catch {}
              }}
              style={{ flex: 1, background: "#0f0e26", border: "1px solid #4338ca", borderRadius: 6, padding: "6px 12px", color: "#e2e8f0", fontSize: 12, fontFamily: "JetBrains Mono", outline: "none" }}
            />
            <span style={{ fontSize: 11, color: "#6366f1" }}>Required for generation. Stored in session only.</span>
          </div>
        </div>
      )}
      {!serverHasKey && apiKey && (
        <div style={{ background: "rgba(34,197,94,0.08)", borderBottom: "1px solid rgba(34,197,94,0.2)", padding: "6px 24px" }}>
          <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 11, color: "#22c55e" }}>✓ API key configured</span>
            <button onClick={() => { setApiKey(""); try { sessionStorage.removeItem("anthropic_api_key"); } catch {} }}
              style={{ background: "none", border: "none", color: "#64748b", fontSize: 11, cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>
              Change key
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div style={{ background: "linear-gradient(135deg,#0b0f1a 0%,#1a1f3a 50%,#0b0f1a 100%)", borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "24px 24px 20px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
            <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#22c55e", boxShadow: "0 0 12px #22c55e" }} />
            <span style={{ fontFamily: "JetBrains Mono", fontSize: 11, letterSpacing: 3, color: "#64748b" }}>WORKDAY TRAINING ENGINE</span>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 700, margin: "4px 0", background: "linear-gradient(135deg,#e2e8f0,#94a3b8)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
            Job Aid Generator
          </h1>
          <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>Configure branding, import BP definitions, generate content, and export client-ready DOCX.</p>
        </div>
      </div>

      {/* Tab Bar */}
      <div style={{ background: "rgba(255,255,255,0.02)", borderBottom: "1px solid rgba(255,255,255,0.06)", padding: "0 24px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", gap: 0 }}>
          {[
            { key: "brand", label: engagementType === "existing" ? "1. Project Setup" : "1. Client Branding" },
            { key: "process", label: "2. Process Config" },
            { key: "import", label: "3. BP Import" },
            { key: "generate", label: "4. Generate" },
            { key: "preview", label: "5. Preview & Export" },
            { key: "repository", label: `Repository${repository.length > 0 ? ` (${repository.length})` : ""}` },
          ].map((t) => (
            <button key={t.key} onClick={() => setActiveTab(t.key)} style={{
              background: "none", border: "none", padding: "12px 16px", cursor: "pointer",
              fontSize: 12, fontWeight: 600, fontFamily: "inherit",
              color: activeTab === t.key ? "#e2e8f0" : "#475569",
              borderBottom: activeTab === t.key ? "2px solid #22c55e" : "2px solid transparent",
            }}>{t.label}</button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px" }}>

        {/* TAB: BRANDING */}
        {activeTab === "brand" && (
          <div style={{ maxWidth: 740 }}>

            {/* ─── ENGAGEMENT TYPE SELECTOR ─── */}
            {!engagementType && (
              <div>
                <h2 style={{ fontSize: 20, fontWeight: 700, color: "#e2e8f0", margin: "0 0 4px" }}>Project Setup</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 24px" }}>How should this project be configured?</p>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <button onClick={() => setEngagementType("new")} style={{
                    background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
                    borderRadius: 12, padding: "28px 20px", textAlign: "left", cursor: "pointer", transition: "all 0.2s",
                  }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#22c55e"; e.currentTarget.style.background = "#22c55e08"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; e.currentTarget.style.background = "rgba(255,255,255,0.03)"; }}
                  >
                    <div style={{ fontSize: 28, marginBottom: 10 }}>🆕</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#e2e8f0", marginBottom: 6 }}>New Client Engagement</div>
                    <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
                      Set up branding from scratch. Generate a template, iterate with client feedback, then lock it in for all future job aids.
                    </div>
                  </button>
                  <button onClick={() => setEngagementType("existing")} style={{
                    background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
                    borderRadius: 12, padding: "28px 20px", textAlign: "left", cursor: "pointer", transition: "all 0.2s",
                  }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#2563eb"; e.currentTarget.style.background = "#2563eb08"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = "rgba(255,255,255,0.08)"; e.currentTarget.style.background = "rgba(255,255,255,0.03)"; }}
                  >
                    <div style={{ fontSize: 28, marginBottom: 10 }}>📂</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#e2e8f0", marginBottom: 6 }}>Existing Engagement</div>
                    <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
                      Upload a client-approved template (.doc). The tool will match its formatting, structure, and tone for all generated content.
                    </div>
                  </button>
                </div>
              </div>
            )}

            {/* ─── EXISTING ENGAGEMENT: Template Upload ─── */}
            {engagementType === "existing" && (
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <div>
                    <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: "0 0 4px" }}>Existing Engagement Setup</h2>
                    <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>Upload the client's approved template. All formatting, colors, and layout come from the template — no branding config needed.</p>
                  </div>
                  <button onClick={resetTemplate} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "6px 14px", fontSize: 11, color: "#94a3b8", cursor: "pointer", fontFamily: "inherit" }}>
                    ← Change Type
                  </button>
                </div>

                {/* Client Name — only thing needed */}
                <div style={{ marginBottom: 16 }}>
                  <label style={sty.label}>Client Name</label>
                  <input style={sty.input} value={brand.clientName} onChange={(e) => setBrand((b) => ({ ...b, clientName: e.target.value }))} placeholder="Acme Corporation" />
                </div>

                {/* Template Upload */}
                <div style={{ marginBottom: 20 }}>
                  <label style={sty.label}>Approved Template</label>
                  <div style={{ fontSize: 11, color: "#64748b", marginBottom: 8 }}>
                    Supports <strong style={{ color: "#e2e8f0" }}>.docx</strong>, <strong style={{ color: "#e2e8f0" }}>.doc</strong>, and <strong style={{ color: "#e2e8f0" }}>.html/.htm</strong>. For best fidelity (landscape, headers, exact styles), save from Word as "Web Page (.htm)".
                  </div>
                  <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, overflow: "hidden" }}>
                    {!template.uploadedTemplateName ? (
                      <div
                        onClick={() => templateInputRef.current?.click()}
                        style={{ padding: "32px 20px", textAlign: "center", cursor: "pointer", border: "2px dashed rgba(255,255,255,0.12)", borderRadius: 10, margin: 2 }}
                        onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#2563eb")}
                        onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)")}
                      >
                        <div style={{ fontSize: 28, marginBottom: 8, opacity: 0.4 }}>📄</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0", marginBottom: 4 }}>Upload Client-Approved Template</div>
                        <div style={{ fontSize: 12, color: "#64748b" }}>.docx, .doc, .htm, or .html — the exported Word file will inherit this template's page layout, styles, and formatting.</div>
                      </div>
                    ) : (
                      <div style={{ padding: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: template.uploadedTemplateContent ? 12 : 0 }}>
                          <div style={{ fontSize: 28 }}>📄</div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>{template.uploadedTemplateName}</div>
                            {template._rawTemplateHtml ? (
                              <div style={{ fontSize: 11, color: "#22c55e", marginTop: 3 }}>✓ Template parsed — page layout, styles, and headers captured</div>
                            ) : (
                              <div style={{ fontSize: 11, color: "#f59e0b", marginTop: 3 }}>⚠ File could not be parsed as HTML. Try saving as .doc (Word 97-2003) or .htm from Word.</div>
                            )}
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button onClick={() => templateInputRef.current?.click()} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "6px 12px", fontSize: 11, color: "#94a3b8", cursor: "pointer", fontFamily: "inherit" }}>Replace</button>
                            <button onClick={() => setTemplate((t) => ({ ...t, uploadedTemplateName: "", uploadedTemplateContent: "", customInstructions: "", _rawTemplateHtml: "", status: "draft", approvedAt: null }))} style={{ background: "rgba(220,38,38,0.1)", border: "1px solid rgba(220,38,38,0.2)", borderRadius: 6, padding: "6px 12px", fontSize: 11, color: "#dc2626", cursor: "pointer", fontFamily: "inherit" }}>Remove</button>
                          </div>
                        </div>
                        {/* Show parse results */}
                        {template.uploadedTemplateContent && (
                          <div style={{ background: "rgba(0,0,0,0.2)", borderRadius: 6, padding: "10px 12px", fontSize: 11, fontFamily: "JetBrains Mono", color: "#94a3b8", lineHeight: 1.7, whiteSpace: "pre-wrap", maxHeight: 140, overflow: "auto" }}>
                            <div style={{ fontSize: 10, color: "#22c55e", letterSpacing: 1, marginBottom: 6 }}>DETECTED TEMPLATE PROPERTIES</div>
                            {template.uploadedTemplateContent}
                          </div>
                        )}
                      </div>
                    )}
                    <input ref={templateInputRef} type="file" accept=".doc,.docx,.html,.htm" onChange={handleTemplateUpload} style={{ display: "none" }} />
                  </div>
                </div>

                {/* Page Layout — explicit controls since auto-detection is unreliable */}
                {template.uploadedTemplateName && (
                  <div style={{ marginBottom: 20, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, padding: 16 }}>
                    <div style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#64748b", letterSpacing: 1, marginBottom: 12 }}>PAGE LAYOUT & BRANDING</div>
                    <div style={{ fontSize: 11, color: "#64748b", marginBottom: 12 }}>
                      Set these to match your template's print layout. Auto-detection from the file is often unreliable — what you set here is what the exported Word doc will use.
                    </div>

                    {/* Orientation */}
                    <div style={{ marginBottom: 14 }}>
                      <label style={{ ...sty.label, marginBottom: 6 }}>Page Orientation</label>
                      <div style={{ display: "flex", gap: 8 }}>
                        {["portrait", "landscape"].map(o => (
                          <button key={o} onClick={() => setTemplatePageSetup(p => ({ ...p, orientation: o }))}
                            style={{
                              flex: 1, padding: "10px 16px", borderRadius: 8, border: templatePageSetup.orientation === o ? "2px solid #2563eb" : "1px solid rgba(255,255,255,0.1)",
                              background: templatePageSetup.orientation === o ? "#2563eb15" : "rgba(255,255,255,0.03)",
                              color: templatePageSetup.orientation === o ? "#e2e8f0" : "#94a3b8",
                              cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600, textTransform: "capitalize",
                              display: "flex", alignItems: "center", gap: 8, justifyContent: "center",
                            }}>
                            <span style={{ display: "inline-block", width: o === "landscape" ? 24 : 16, height: o === "landscape" ? 16 : 24, border: "2px solid currentColor", borderRadius: 2, opacity: 0.5 }} />
                            {o}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Margins */}
                    <div style={{ marginBottom: 14 }}>
                      <label style={{ ...sty.label, marginBottom: 6 }}>Margins (inches)</label>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                        {[
                          { key: "marginTop", label: "Top" },
                          { key: "marginBottom", label: "Bottom" },
                          { key: "marginLeft", label: "Left" },
                          { key: "marginRight", label: "Right" },
                        ].map(m => (
                          <div key={m.key}>
                            <div style={{ fontSize: 10, color: "#64748b", marginBottom: 3 }}>{m.label}</div>
                            <input
                              type="number" step="0.25" min="0" max="3"
                              value={templatePageSetup[m.key]}
                              onChange={(e) => setTemplatePageSetup(p => ({ ...p, [m.key]: e.target.value }))}
                              style={{ ...sty.input, padding: "6px 8px", fontSize: 12, textAlign: "center" }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Template colors — let user confirm/override */}
                    <div style={{ marginBottom: 8 }}>
                      <label style={{ ...sty.label, marginBottom: 6 }}>Template Colors</label>
                      <div style={{ fontSize: 10, color: "#64748b", marginBottom: 8 }}>
                        {(template._templateColors || []).length > 0
                          ? "Detected from template — adjust if incorrect:"
                          : "No colors auto-detected — set to match your template:"}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                        {[
                          { key: "headingColor", label: "Heading Color", idx: 0 },
                          { key: "accentColor", label: "Accent / Border", idx: 1 },
                          { key: "bgColor", label: "Background Tint", idx: 2 },
                        ].map(c => {
                          const detected = (template._templateColors || [])[c.idx];
                          const val = templatePageSetup[c.key] || detected || (c.idx === 0 ? "#003366" : c.idx === 1 ? "#0070C0" : "#F0F4F8");
                          return (
                            <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <div style={{ position: "relative" }}>
                                <div style={{ width: 28, height: 28, borderRadius: 6, background: val, border: "2px solid rgba(255,255,255,0.15)", cursor: "pointer" }}
                                  onClick={() => document.getElementById(`tpl-color-${c.key}`)?.click()} />
                                <input id={`tpl-color-${c.key}`} type="color" value={val}
                                  onChange={(e) => setTemplatePageSetup(p => ({ ...p, [c.key]: e.target.value }))}
                                  style={{ position: "absolute", top: 0, left: 0, width: 28, height: 28, opacity: 0, cursor: "pointer" }} />
                              </div>
                              <div>
                                <div style={{ fontSize: 11, color: "#94a3b8" }}>{c.label}</div>
                                <div style={{ fontSize: 9, color: "#475569", fontFamily: "JetBrains Mono" }}>{val}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Supplemental notes */}
                <div style={{ marginBottom: 16 }}>
                  <label style={sty.label}>Additional Template Notes (optional)</label>
                  <textarea
                    style={sty.textarea}
                    value={template.currentFeedback}
                    onChange={(e) => setTemplate((t) => ({ ...t, currentFeedback: e.target.value }))}
                    placeholder="Any specific rules not captured in the template: step numbering conventions, screenshot placement, specific terminology, etc."
                  />
                  {template.currentFeedback && (
                    <button onClick={() => {
                      const instr = template.customInstructions
                        ? `${template.customInstructions}\n\nADDITIONAL FORMATTING NOTES: ${template.currentFeedback}`
                        : `ADDITIONAL FORMATTING NOTES: ${template.currentFeedback}`;
                      setTemplate((t) => ({ ...t, customInstructions: instr, currentFeedback: "" }));
                    }} style={{ marginTop: 8, background: "#2563eb", color: "white", border: "none", borderRadius: 6, padding: "8px 16px", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                      Save Notes
                    </button>
                  )}
                </div>

                {/* Reference Examples */}
                {renderExamplesSection()}

                <button onClick={() => setActiveTab("process")} disabled={!template.uploadedTemplateName} style={{
                  marginTop: 12,
                  background: template.uploadedTemplateName ? "#22c55e" : "#333",
                  color: template.uploadedTemplateName ? "white" : "#666",
                  border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 14, fontWeight: 600,
                  cursor: template.uploadedTemplateName ? "pointer" : "not-allowed", fontFamily: "inherit",
                }}>
                  Next: Configure Process →
                </button>
              </div>
            )}

            {/* ─── NEW ENGAGEMENT: Full branding + template iteration ─── */}
            {engagementType === "new" && (
              <div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                  <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: 0 }}>New Engagement — Branding & Template</h2>
                  <button onClick={resetTemplate} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "6px 14px", fontSize: 11, color: "#94a3b8", cursor: "pointer", fontFamily: "inherit" }}>
                    ← Change Type
                  </button>
                </div>
                <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 16px" }}>Set up branding, generate your first job aid as a template, then iterate with client feedback until approved.</p>

                {/* Template Status Indicator */}
                <div style={{
                  background: template.status === "approved" ? "#22c55e10" : template.status === "iterating" ? "#f59e0b10" : "rgba(255,255,255,0.02)",
                  border: `1px solid ${template.status === "approved" ? "#22c55e30" : template.status === "iterating" ? "#f59e0b30" : "rgba(255,255,255,0.06)"}`,
                  borderRadius: 10, padding: "14px 16px", marginBottom: 16,
                }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{
                        width: 10, height: 10, borderRadius: "50%",
                        background: template.status === "approved" ? "#22c55e" : template.status === "iterating" ? "#f59e0b" : "#64748b",
                        boxShadow: template.status === "approved" ? "0 0 8px #22c55e" : template.status === "iterating" ? "0 0 8px #f59e0b" : "none",
                      }} />
                      <span style={{ fontSize: 12, fontWeight: 700, fontFamily: "JetBrains Mono", letterSpacing: 0.5, color: template.status === "approved" ? "#22c55e" : template.status === "iterating" ? "#f59e0b" : "#94a3b8" }}>
                        {template.status === "approved" ? "TEMPLATE APPROVED" : template.status === "iterating" ? `ITERATING — v${template.version}` : "TEMPLATE DRAFT — v1"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {template.status !== "draft" && template.status !== "approved" && (
                        <button onClick={approveTemplate} style={{ background: "#22c55e20", border: "1px solid #22c55e40", borderRadius: 6, padding: "5px 14px", fontSize: 11, fontWeight: 600, color: "#22c55e", cursor: "pointer", fontFamily: "inherit" }}>
                          Approve Template
                        </button>
                      )}
                      {template.status === "approved" && (
                        <span style={{ fontSize: 11, color: "#64748b" }}>Locked — {new Date(template.approvedAt).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>

                  {/* Feedback History */}
                  {template.feedbackHistory.length > 0 && (
                    <div style={{ marginTop: 12, borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 10 }}>
                      <div style={{ fontSize: 10, fontFamily: "JetBrains Mono", color: "#64748b", letterSpacing: 1, marginBottom: 6 }}>FEEDBACK HISTORY</div>
                      {template.feedbackHistory.map((fb, i) => (
                        <div key={i} style={{ fontSize: 11, color: "#94a3b8", padding: "4px 0", borderBottom: i < template.feedbackHistory.length - 1 ? "1px solid rgba(255,255,255,0.03)" : "none", display: "flex", gap: 8 }}>
                          <span style={{ fontFamily: "JetBrains Mono", color: "#64748b", minWidth: 24 }}>v{fb.version}</span>
                          <span style={{ flex: 1 }}>{fb.feedback}</span>
                          <span style={{ color: "#475569", fontSize: 10, whiteSpace: "nowrap" }}>{new Date(fb.timestamp).toLocaleDateString()}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Feedback */}
                  {template.status !== "approved" && template.status !== "draft" && (
                    <div style={{ marginTop: 10 }}>
                      <textarea
                        style={{ ...sty.textarea, minHeight: 60, fontSize: 12 }}
                        value={template.currentFeedback}
                        onChange={(e) => setTemplate((t) => ({ ...t, currentFeedback: e.target.value }))}
                        placeholder="Paste client feedback here: 'Make the step headers darker', 'Add more spacing between sections', 'Use action verbs in step titles', etc."
                      />
                      <button onClick={submitTemplateFeedback} disabled={!template.currentFeedback.trim()} style={{
                        marginTop: 6, background: template.currentFeedback.trim() ? "#f59e0b" : "#333",
                        color: template.currentFeedback.trim() ? "white" : "#666",
                        border: "none", borderRadius: 6, padding: "8px 16px", fontSize: 12, fontWeight: 600,
                        cursor: template.currentFeedback.trim() ? "pointer" : "not-allowed", fontFamily: "inherit",
                      }}>
                        Submit Feedback & Increment Version
                      </button>
                    </div>
                  )}

                  {/* First generation prompt */}
                  {template.status === "draft" && (
                    <div style={{ marginTop: 10, fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
                      Configure branding below, then generate your first job aid. Send it to the client for feedback, then return here to add their feedback and regenerate.
                    </div>
                  )}
                </div>

                {/* Reference Examples */}
                {renderExamplesSection()}

                {/* Client Name */}
                <div style={{ marginBottom: 16 }}>
                  <label style={sty.label}>Client Name</label>
                  <input style={sty.input} value={brand.clientName} onChange={(e) => setBrand((b) => ({ ...b, clientName: e.target.value }))} placeholder="Acme Corporation" />
                </div>

                {/* Logo Upload */}
                <div style={{ marginBottom: 20 }}>
                  <label style={sty.label}>Client Logo</label>
                  <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, overflow: "hidden" }}>
                    {!brand.logoDataUrl ? (
                      <div
                        onClick={() => logoInputRef.current?.click()}
                        style={{ padding: "36px 20px", textAlign: "center", cursor: "pointer", transition: "border-color 0.2s", border: "2px dashed rgba(255,255,255,0.12)", borderRadius: 10, margin: 2 }}
                        onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#22c55e")}
                        onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.12)")}
                      >
                        <div style={{ fontSize: 32, marginBottom: 8, opacity: 0.4 }}>🎨</div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0", marginBottom: 4 }}>Upload Client Logo</div>
                        <div style={{ fontSize: 12, color: "#64748b" }}>PNG, JPG, or SVG — brand colors will be auto-extracted</div>
                      </div>
                    ) : (
                      <div style={{ padding: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                          <div style={{ background: "white", borderRadius: 8, padding: 12, display: "flex", alignItems: "center", justifyContent: "center", minWidth: 100, minHeight: 60 }}>
                            <img src={brand.logoDataUrl} alt="Client Logo" style={{ maxWidth: 120, maxHeight: 60, objectFit: "contain" }} />
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>{brand.logoFileName}</div>
                            <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{brand.logoWidth} x {brand.logoHeight}px</div>
                            {extractingColors ? (
                              <div style={{ fontSize: 11, color: "#22c55e", marginTop: 6 }}>⚙️ Extracting brand colors...</div>
                            ) : (
                              <div style={{ fontSize: 11, color: "#22c55e", marginTop: 6 }}>✓ Colors extracted</div>
                            )}
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <button onClick={() => logoInputRef.current?.click()} style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 6, padding: "6px 12px", fontSize: 11, color: "#94a3b8", cursor: "pointer", fontFamily: "inherit" }}>Replace</button>
                            <button onClick={removeLogo} style={{ background: "rgba(220,38,38,0.1)", border: "1px solid rgba(220,38,38,0.2)", borderRadius: 6, padding: "6px 12px", fontSize: 11, color: "#dc2626", cursor: "pointer", fontFamily: "inherit" }}>Remove</button>
                          </div>
                        </div>
                      </div>
                    )}
                    <input ref={logoInputRef} type="file" accept=".png,.jpg,.jpeg,.svg,.webp" onChange={handleLogoUpload} style={{ display: "none" }} />
                  </div>
                </div>

                {/* Colors */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                    <label style={{ ...sty.label, marginBottom: 0 }}>Brand Colors {brand.logoDataUrl ? "(extracted)" : "(manual)"}</label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                    {[
                      { key: "primaryColor", label: "Primary", desc: "Headers & step bars" },
                      { key: "secondaryColor", label: "Secondary", desc: "Tips & callouts" },
                      { key: "accentColor", label: "Accent", desc: "Tables & screenshots" },
                    ].map((c) => (
                      <div key={c.key} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 8, padding: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                          <div style={{ position: "relative" }}>
                            <div style={{ width: 32, height: 32, borderRadius: 6, background: brand[c.key], border: "2px solid rgba(255,255,255,0.1)", cursor: "pointer" }} onClick={() => document.getElementById(`color-${c.key}`)?.click()} />
                            <input id={`color-${c.key}`} type="color" value={brand[c.key]} onChange={(e) => setBrand((b) => ({ ...b, [c.key]: e.target.value }))} style={{ position: "absolute", top: 0, left: 0, width: 32, height: 32, opacity: 0, cursor: "pointer" }} />
                          </div>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: "#e2e8f0" }}>{c.label}</div>
                            <div style={{ fontSize: 10, color: "#64748b" }}>{c.desc}</div>
                          </div>
                        </div>
                        <input style={{ ...sty.input, fontSize: 11, fontFamily: "JetBrains Mono", padding: "6px 10px" }} value={brand[c.key]} onChange={(e) => setBrand((b) => ({ ...b, [c.key]: e.target.value }))} />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Fonts & Settings */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
                  <div>
                    <label style={sty.label}>Heading Font</label>
                    <select style={sty.select} value={brand.fontHeading} onChange={(e) => setBrand((b) => ({ ...b, fontHeading: e.target.value }))}>
                      {["Calibri", "Arial", "Segoe UI", "Helvetica", "Verdana", "Georgia", "Cambria", "Trebuchet MS"].map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={sty.label}>Body Font</label>
                    <select style={sty.select} value={brand.fontBody} onChange={(e) => setBrand((b) => ({ ...b, fontBody: e.target.value }))}>
                      {["Calibri", "Arial", "Segoe UI", "Helvetica", "Verdana", "Georgia", "Cambria", "Trebuchet MS"].map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={sty.label}>Document ID Prefix</label>
                    <input style={sty.input} value={brand.documentPrefix} onChange={(e) => setBrand((b) => ({ ...b, documentPrefix: e.target.value }))} placeholder="JA" />
                  </div>
                </div>
                <div style={{ marginBottom: 16 }}>
                  <label style={sty.label}>Confidentiality / Disclaimer Text</label>
                  <textarea style={sty.textarea} value={brand.confidentialityText} onChange={(e) => setBrand((b) => ({ ...b, confidentialityText: e.target.value }))} />
                </div>

                {/* Brand Preview */}
                <div style={{ padding: 20, background: "rgba(255,255,255,0.03)", borderRadius: 10, border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#64748b", letterSpacing: 1, marginBottom: 12 }}>BRAND PREVIEW</div>
                  <div style={{ background: brand.primaryColor, padding: "12px 16px", color: "white", borderRadius: "6px 6px 0 0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <div style={{ fontSize: 10, opacity: 0.7, letterSpacing: 1 }}>{(brand.clientName || "CLIENT").toUpperCase()} | WORKDAY JOB AID</div>
                      <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>Sample Process Title</div>
                    </div>
                    {brand.logoDataUrl && (
                      <div style={{ background: "white", borderRadius: 4, padding: "4px 8px", display: "flex", alignItems: "center" }}>
                        <img src={brand.logoDataUrl} alt="Logo" style={{ maxHeight: 32, maxWidth: 80, objectFit: "contain" }} />
                      </div>
                    )}
                  </div>
                  <div style={{ background: brand.secondaryColor, padding: "6px 16px", color: "white", fontSize: 11 }}>Module: HCM Core | Process: Hire Employee | Audience: Manager</div>
                  <div style={{ padding: 16, background: "white", borderRadius: "0 0 6px 6px" }}>
                    <div style={{ background: `#${lightenColor(brand.primaryColor, 0.88)}`, borderLeft: `4px solid ${brand.primaryColor}`, padding: "10px 14px", borderRadius: "0 4px 4px 0", marginBottom: 12 }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: brand.primaryColor }}>Overview Box</div>
                      <div style={{ fontSize: 11, color: "#555" }}>This is how overview content will appear.</div>
                    </div>
                    <div style={{ border: `2px dashed ${brand.accentColor}`, padding: "16px", textAlign: "center", borderRadius: 6, background: `#${lightenColor(brand.accentColor, 0.88)}` }}>
                      <div style={{ fontSize: 10, color: brand.accentColor, fontWeight: 700 }}>[ SCREENSHOT PLACEHOLDER ]</div>
                    </div>
                    <div style={{ background: "#fef9ee", borderLeft: `4px solid ${brand.secondaryColor}`, padding: "8px 12px", marginTop: 12, borderRadius: "0 4px 4px 0", fontSize: 11 }}>
                      <strong style={{ color: brand.secondaryColor }}>TIP:</strong> <span style={{ color: "#555" }}>Best practice guidance appears here.</span>
                    </div>
                  </div>
                </div>

                <button onClick={() => setActiveTab("process")} style={{ marginTop: 20, background: "#22c55e", color: "white", border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                  Next: Configure Process →
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB: PROCESS CONFIG */}
        {activeTab === "process" && (
          <div style={{ maxWidth: 700 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: "0 0 4px" }}>Process Configuration</h2>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 20px" }}>Select the Workday module, process, audiences, and detail level.</p>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <label style={sty.label}>Workday Module</label>
                <select style={sty.select} value={selectedModule} onChange={(e) => { setSelectedModule(e.target.value); setSelectedProcess(""); }}>
                  <option value="">Select module...</option>
                  {Object.keys(WORKDAY_MODULES).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>

              <div>
                <label style={sty.label}>Business Process</label>
                <select style={sty.select} value={selectedProcess} onChange={(e) => setSelectedProcess(e.target.value)} disabled={!selectedModule}>
                  <option value="">Select process...</option>
                  {(WORKDAY_MODULES[selectedModule] || []).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              <div>
                <label style={sty.label}>Target Audiences (select all that apply)</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {AUDIENCES.map((a) => (
                    <button key={a} onClick={() => setSelectedAudiences((prev) => prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a])} style={{
                      background: selectedAudiences.includes(a) ? "#22c55e20" : "rgba(255,255,255,0.03)",
                      border: selectedAudiences.includes(a) ? "1px solid #22c55e50" : "1px solid rgba(255,255,255,0.08)",
                      borderRadius: 6, padding: "6px 12px", fontSize: 12, color: selectedAudiences.includes(a) ? "#22c55e" : "#94a3b8",
                      cursor: "pointer", fontFamily: "inherit", fontWeight: selectedAudiences.includes(a) ? 600 : 400,
                    }}>{a}</button>
                  ))}
                </div>
              </div>

              <div>
                <label style={sty.label}>Detail Level</label>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {DETAIL_LEVELS.map((d) => (
                    <button key={d.id} onClick={() => setDetailLevel(d.id)} style={{
                      background: detailLevel === d.id ? "#22c55e15" : "rgba(255,255,255,0.02)",
                      border: detailLevel === d.id ? "1px solid #22c55e40" : "1px solid rgba(255,255,255,0.06)",
                      borderRadius: 8, padding: "12px 16px", textAlign: "left", cursor: "pointer",
                    }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: detailLevel === d.id ? "#22c55e" : "#e2e8f0" }}>{d.label}</div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{d.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={sty.label}>Additional Configuration Context (optional)</label>
                <textarea style={sty.textarea} value={configContext} onChange={(e) => setConfigContext(e.target.value)} placeholder="Describe any client-specific configurations: approval chains, custom fields, security roles, business rules, naming conventions, etc. The more detail you provide, the more accurate the generated content." />
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button onClick={() => setActiveTab("brand")} style={{ background: "rgba(255,255,255,0.06)", color: "#94a3b8", border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
                ← Back
              </button>
              <button onClick={() => setActiveTab("import")} style={{ background: "#22c55e", color: "white", border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                Next: Import BP Definition →
              </button>
            </div>
          </div>
        )}

        {/* TAB: BP IMPORT */}
        {activeTab === "import" && (
          <div style={{ maxWidth: 700 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: "0 0 4px" }}>Import Business Process Definition</h2>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 20px" }}>
              Upload the client's BP definition export from Workday (.xlsx). This ensures the generated job aid matches their specific approval steps, routing, conditions, and custom configurations.
            </p>

            <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, padding: 24 }}>
              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: "2px dashed rgba(255,255,255,0.15)", borderRadius: 10, padding: "40px 20px",
                  textAlign: "center", cursor: "pointer", transition: "border-color 0.2s",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#22c55e")}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = "rgba(255,255,255,0.15)")}
              >
                <div style={{ fontSize: 36, marginBottom: 10, opacity: 0.4 }}>📁</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0", marginBottom: 4 }}>
                  {bpFileName ? bpFileName : "Click to upload BP Definition (.xlsx)"}
                </div>
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  Supports .xlsx, .xls, and .csv files exported from Workday
                </div>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleBpFileUpload} style={{ display: "none" }} />
              </div>

              {bpImportData && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12, fontFamily: "JetBrains Mono", color: "#22c55e", marginBottom: 8, letterSpacing: 1 }}>
                    FILE PARSED SUCCESSFULLY
                  </div>
                  <div style={{
                    background: "rgba(0,0,0,0.3)", borderRadius: 8, padding: 14,
                    fontSize: 11, fontFamily: "JetBrains Mono", color: "#94a3b8",
                    maxHeight: 200, overflowY: "auto", whiteSpace: "pre-wrap", lineHeight: 1.6,
                  }}>
                    {bpImportRaw}
                  </div>
                </div>
              )}
            </div>

            <div style={{ marginTop: 16, padding: 16, background: "rgba(255,255,255,0.02)", borderRadius: 8, border: "1px solid rgba(255,255,255,0.06)" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#64748b", marginBottom: 8, fontFamily: "JetBrains Mono" }}>HOW TO EXPORT FROM WORKDAY</div>
              <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.7 }}>
                In the client's Workday tenant, search for the business process (e.g., "Hire Employee") and navigate to the Business Process Definition. Use the "Export to Excel" action from the related actions menu. This export includes all steps, conditions, security groups, approval routing, and notification configurations that make their process unique.
              </div>
            </div>

            <div style={{ marginTop: 16, padding: 16, background: "#22c55e10", borderRadius: 8, border: "1px solid #22c55e30" }}>
              <div style={{ fontSize: 12, color: "#22c55e", fontWeight: 600, marginBottom: 4 }}>This step is optional but strongly recommended</div>
              <div style={{ fontSize: 12, color: "#94a3b8", lineHeight: 1.6 }}>
                Without the BP import, the generator will produce generic Workday steps. With it, every approval step, conditional routing rule, and custom notification will be reflected in the output — making the job aid truly client-specific.
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button onClick={() => setActiveTab("process")} style={{ background: "rgba(255,255,255,0.06)", color: "#94a3b8", border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
                ← Back
              </button>
              <button onClick={() => setActiveTab("generate")} style={{ background: "#22c55e", color: "white", border: "none", borderRadius: 8, padding: "12px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
                Next: Generate Content →
              </button>
            </div>
          </div>
        )}

        {/* TAB: GENERATE */}
        {activeTab === "generate" && (
          <div style={{ maxWidth: 700 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: "0 0 4px" }}>Generate Job Aid Content</h2>
            <p style={{ fontSize: 13, color: "#64748b", margin: "0 0 20px" }}>Review your configuration and generate the AI-powered content.</p>

            {/* Config Summary */}
            <div style={{ background: "rgba(255,255,255,0.03)", borderRadius: 10, border: "1px solid rgba(255,255,255,0.06)", padding: 20, marginBottom: 20 }}>
              <div style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#64748b", letterSpacing: 1, marginBottom: 12 }}>CONFIGURATION SUMMARY</div>
              {[
                { label: "Client", value: brand.clientName || "(not set)", ok: !!brand.clientName },
                { label: "Template", value: template.status === "approved" ? `Approved (v${template.version})${template.uploadedTemplateName ? ` — ${template.uploadedTemplateName}` : ""}` : template.status === "iterating" ? `Iterating (v${template.version}) — ${template.feedbackHistory.length} feedback rounds` : "Draft — first generation", ok: true },
                { label: "Module", value: selectedModule || "(not selected)", ok: !!selectedModule },
                { label: "Process", value: selectedProcess || "(not selected)", ok: !!selectedProcess },
                { label: "Audiences", value: selectedAudiences.join(", ") || "(none selected)", ok: selectedAudiences.length > 0 },
                { label: "Detail Level", value: DETAIL_LEVELS.find((d) => d.id === detailLevel)?.label, ok: true },
                { label: "BP Import", value: bpFileName || "Not uploaded (generic steps will be used)", ok: true },
                { label: "Reference Examples", value: template.examples.length > 0 ? `${template.examples.length} example${template.examples.length !== 1 ? "s" : ""} uploaded${template.examples.some((e) => e.annotations) ? " (with annotations)" : ""}` : "None — upload examples in Branding tab for better output quality", ok: true },
                { label: "Config Context", value: configContext ? `${configContext.substring(0, 80)}...` : "None provided", ok: true },
              ].map((item, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: i < 7 ? "1px solid rgba(255,255,255,0.04)" : "none", fontSize: 13 }}>
                  <span style={{ color: "#64748b", fontWeight: 600 }}>{item.label}</span>
                  <span style={{ color: item.ok ? "#e2e8f0" : "#f59e0b", textAlign: "right", maxWidth: 400 }}>{item.value}</span>
                </div>
              ))}
            </div>

            {!inputComplete && (
              <div style={{ background: "#f59e0b15", border: "1px solid #f59e0b40", borderRadius: 8, padding: 14, marginBottom: 16, fontSize: 13, color: "#f59e0b" }}>
                Please complete all required fields: Module, Process, and at least one Audience.
              </div>
            )}

            <button
              onClick={generateContent}
              disabled={!inputComplete || generating}
              style={{
                background: inputComplete && !generating ? "#22c55e" : "#333",
                color: inputComplete && !generating ? "white" : "#666",
                border: "none", borderRadius: 8, padding: "14px 32px", fontSize: 15, fontWeight: 700,
                cursor: inputComplete && !generating ? "pointer" : "not-allowed",
                fontFamily: "inherit", width: "100%",
              }}
            >
              {generating ? "Generating Job Aid Content..." : "Generate Job Aid Content"}
            </button>

            {generating && (
              <div style={{ textAlign: "center", marginTop: 20, color: "#64748b", fontSize: 13 }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>⚙️</div>
                AI is generating client-specific step-by-step content...
                {bpFileName && <div style={{ marginTop: 4, color: "#22c55e", fontSize: 12 }}>Using imported BP definition for accuracy</div>}
              </div>
            )}

            {generatedContent?.error && (
              <div style={{ marginTop: 16, background: "#dc262615", border: "1px solid #dc262640", borderRadius: 8, padding: 14, fontSize: 13, color: "#dc2626" }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>Generation Error</div>
                <div>{generatedContent.error}</div>
                <div style={{ marginTop: 10, fontSize: 12, color: "#94a3b8" }}>
                  Try again — or switch to a lower detail level (Quick Reference or Standard) for more reliable results. If using a BP import, very large files may also contribute to truncation.
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB: PREVIEW & EXPORT */}
        {activeTab === "preview" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: 0 }}>Preview & Export</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: "4px 0 0" }}>
                  {generatedContent?._useClientTemplate
                    ? "Generated content will export using the client's template formatting (page layout, styles, orientation)."
                    : "Review the generated content. Export to Word, or approve and move to the next process."
                  }
                  {generatedContent?._useClientTemplate && (
                    <span style={{ display: "inline-block", marginLeft: 8, fontSize: 10, fontFamily: "JetBrains Mono", color: "#2563eb", background: "#2563eb15", padding: "2px 8px", borderRadius: 4 }}>CLIENT TEMPLATE MODE</span>
                  )}
                </p>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => { setActiveTab("generate"); }} style={{ background: "rgba(255,255,255,0.06)", color: "#94a3b8", border: "none", borderRadius: 8, padding: "10px 20px", fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
                  ← Regenerate
                </button>
                <button onClick={exportDocx} disabled={exportingDocx || !generatedContent || generatedContent.error} style={{
                  background: !exportingDocx ? "#22c55e" : "#333", color: !exportingDocx ? "white" : "#666",
                  border: "none", borderRadius: 8, padding: "10px 24px", fontSize: 13, fontWeight: 700,
                  cursor: !exportingDocx ? "pointer" : "not-allowed", fontFamily: "inherit",
                }}>
                  {exportingDocx ? "Exporting..." : "Export to Word (.doc)"}
                </button>
                <button onClick={approveToRepository} disabled={!generatedContent || generatedContent.error} style={{
                  background: "#2563eb", color: "white",
                  border: "none", borderRadius: 8, padding: "10px 24px", fontSize: 13, fontWeight: 700,
                  cursor: generatedContent && !generatedContent.error ? "pointer" : "not-allowed", fontFamily: "inherit",
                }}>
                  Approve & Next Process →
                </button>
              </div>
            </div>

            {/* Screenshot Capture Guide */}
            {generatedContent?.screenshotCaptureGuide?.length > 0 && (
              <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)", borderRadius: 10, padding: 16, marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontFamily: "JetBrains Mono", color: "#f59e0b", letterSpacing: 1, marginBottom: 10 }}>SCREENSHOT CAPTURE CHECKLIST</div>
                {generatedContent.screenshotCaptureGuide.map((s, i) => (
                  <div key={i} style={{ display: "flex", gap: 12, padding: "8px 0", borderBottom: i < generatedContent.screenshotCaptureGuide.length - 1 ? "1px solid rgba(255,255,255,0.04)" : "none", fontSize: 12 }}>
                    <span style={{ color: "#f59e0b", fontWeight: 700, fontFamily: "JetBrains Mono", minWidth: 20 }}>{s.order}.</span>
                    <div>
                      <div style={{ color: "#e2e8f0", fontWeight: 600 }}>{s.screen}</div>
                      <div style={{ color: "#94a3b8", marginTop: 2 }}>{s.whatToCapture}</div>
                      {s.annotations && <div style={{ color: "#64748b", marginTop: 2, fontStyle: "italic" }}>Annotate: {s.annotations}</div>}
                      {s.fileName && <div style={{ color: "#475569", marginTop: 2, fontFamily: "JetBrains Mono", fontSize: 11 }}>File: {s.fileName}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* HTML Preview */}
            {previewHtml && (
              <div style={{ background: "white", borderRadius: 10, overflow: "hidden", boxShadow: "0 4px 24px rgba(0,0,0,0.3)" }}>
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              </div>
            )}
          </div>
        )}

        {/* TAB: REPOSITORY */}
        {activeTab === "repository" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 600, color: "#e2e8f0", margin: "0 0 4px" }}>Job Aid Repository</h2>
                <p style={{ fontSize: 13, color: "#64748b", margin: 0 }}>
                  {repository.length === 0
                    ? "No job aids approved yet. Generate and approve content from the Preview tab."
                    : `${repository.length} job aid${repository.length !== 1 ? "s" : ""} approved. Track status, re-export, or start the next process.`
                  }
                </p>
              </div>
              {repository.length > 0 && (
                <button onClick={() => { setActiveTab("process"); }} style={{
                  background: "#22c55e", color: "white", border: "none", borderRadius: 8,
                  padding: "10px 20px", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                }}>
                  + Create Next Job Aid
                </button>
              )}
            </div>

            {/* Progress Overview */}
            {repository.length > 0 && (() => {
              const byStatus = { approved: 0, exported: 0, screenshots_added: 0, delivered: 0 };
              repository.forEach((r) => { byStatus[r.status] = (byStatus[r.status] || 0) + 1; });
              const total = repository.length;
              const statusDefs = [
                { key: "approved", label: "Approved", color: "#2563eb", icon: "✓" },
                { key: "exported", label: "Exported", color: "#f59e0b", icon: "↓" },
                { key: "screenshots_added", label: "Screenshots Added", color: "#8b5cf6", icon: "📸" },
                { key: "delivered", label: "Delivered to Client", color: "#22c55e", icon: "🚀" },
              ];
              return (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 20 }}>
                  {statusDefs.map((s) => (
                    <div key={s.key}
                      onClick={() => setRepoFilter(repoFilter === s.key ? "all" : s.key)}
                      style={{
                        background: repoFilter === s.key ? `${s.color}20` : "rgba(255,255,255,0.03)",
                        border: repoFilter === s.key ? `1px solid ${s.color}50` : "1px solid rgba(255,255,255,0.06)",
                        borderRadius: 8, padding: "12px 14px", cursor: "pointer", transition: "all 0.2s",
                      }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 20 }}>{s.icon}</span>
                        <span style={{ fontSize: 22, fontWeight: 700, fontFamily: "JetBrains Mono", color: s.color }}>{byStatus[s.key] || 0}</span>
                      </div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>{s.label}</div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* Module grouping */}
            {repository.length > 0 && (() => {
              const filtered = repoFilter === "all" ? repository : repository.filter((r) => r.status === repoFilter);
              const grouped = {};
              filtered.forEach((r) => {
                if (!grouped[r.module]) grouped[r.module] = [];
                grouped[r.module].push(r);
              });

              const statusColors = {
                approved: { bg: "#2563eb20", text: "#2563eb", border: "#2563eb40", label: "Approved" },
                exported: { bg: "#f59e0b20", text: "#f59e0b", border: "#f59e0b40", label: "Exported" },
                screenshots_added: { bg: "#8b5cf620", text: "#8b5cf6", border: "#8b5cf640", label: "Screenshots Added" },
                delivered: { bg: "#22c55e20", text: "#22c55e", border: "#22c55e40", label: "Delivered" },
              };

              return Object.entries(grouped).map(([mod, entries]) => (
                <div key={mod} style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontFamily: "JetBrains Mono", color: "#64748b", letterSpacing: 1, marginBottom: 8, padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    {mod.toUpperCase()} ({entries.length})
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {entries.map((entry) => {
                      const sc = statusColors[entry.status] || statusColors.approved;
                      return (
                        <div key={entry.id} style={{
                          background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)",
                          borderRadius: 8, padding: "14px 16px",
                        }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                                <span style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0" }}>{entry.content.title}</span>
                                <span style={{
                                  fontSize: 9, fontWeight: 700, fontFamily: "JetBrains Mono", letterSpacing: 0.5,
                                  background: sc.bg, color: sc.text, border: `1px solid ${sc.border}`,
                                  padding: "2px 8px", borderRadius: 4, textTransform: "uppercase",
                                }}>{sc.label}</span>
                              </div>
                              <div style={{ fontSize: 11, color: "#64748b", display: "flex", gap: 12, flexWrap: "wrap" }}>
                                <span>{entry.process}</span>
                                <span>•</span>
                                <span>{entry.audiences.join(", ")}</span>
                                <span>•</span>
                                <span>{entry.content.steps?.length || 0} steps</span>
                                <span>•</span>
                                <span>{new Date(entry.approvedAt).toLocaleDateString()}</span>
                              </div>
                              {/* Notes */}
                              <div style={{ marginTop: 8 }}>
                                <input
                                  style={{ ...sty.input, fontSize: 11, padding: "6px 10px", background: "rgba(255,255,255,0.02)" }}
                                  placeholder="Add notes (e.g., pending client review, needs screenshot for step 3...)"
                                  value={entry.notes}
                                  onChange={(e) => updateRepoNotes(entry.id, e.target.value)}
                                />
                              </div>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 }}>
                              {/* Status progression */}
                              <select
                                value={entry.status}
                                onChange={(e) => updateRepoStatus(entry.id, e.target.value)}
                                style={{ ...sty.select, fontSize: 11, padding: "5px 8px", width: 150 }}
                              >
                                <option value="approved">Approved</option>
                                <option value="exported">Exported</option>
                                <option value="screenshots_added">Screenshots Added</option>
                                <option value="delivered">Delivered to Client</option>
                              </select>
                              <button onClick={() => loadFromRepo(entry)} style={{
                                background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)",
                                borderRadius: 6, padding: "5px 10px", fontSize: 11, color: "#94a3b8",
                                cursor: "pointer", fontFamily: "inherit",
                              }}>
                                View / Re-Export
                              </button>
                              <button onClick={() => removeFromRepo(entry.id)} style={{
                                background: "rgba(220,38,38,0.08)", border: "1px solid rgba(220,38,38,0.15)",
                                borderRadius: 6, padding: "5px 10px", fontSize: 11, color: "#dc2626",
                                cursor: "pointer", fontFamily: "inherit",
                              }}>
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ));
            })()}

            {/* Empty state */}
            {repository.length === 0 && (
              <div style={{ textAlign: "center", padding: "60px 20px" }}>
                <div style={{ fontSize: 48, marginBottom: 16, opacity: 0.3 }}>📋</div>
                <div style={{ fontSize: 16, fontWeight: 600, color: "#64748b", marginBottom: 8 }}>No approved job aids yet</div>
                <div style={{ fontSize: 13, color: "#475569", marginBottom: 20, maxWidth: 400, margin: "0 auto 20px" }}>
                  Generate a job aid, review the preview, and click "Approve & Next Process" to add it here. Your branding and BP import carry over — just pick the next process.
                </div>
                <button onClick={() => setActiveTab("process")} style={{
                  background: "#22c55e", color: "white", border: "none", borderRadius: 8,
                  padding: "12px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                }}>
                  Start Creating Job Aids
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
