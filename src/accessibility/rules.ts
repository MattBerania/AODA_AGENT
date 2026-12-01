import type { AccessibilityRule } from "../types/accessibility";

export const INLINE_TEXT_CONTRAST_RULE_ID = "inline-text-contrast";

export const accessibilityRules: Record<string, AccessibilityRule> = {
  "image-text-alternative": {
    id: "image-text-alternative",
    title: "Image Text Alternative",
    description:
      "Images must have an appropriate text alternative so people using screen readers can understand their content or purpose.",
    remediation:
      'Provide meaningful alternative text using the alt attribute. Decorative images should use alt="". Other accessible naming mechanisms, such as aria-label or aria-labelledby, may also provide a text alternative.',
    category: "Images",
    severity: "error",
    wcagCriteria: ["1.1.1"],
  },
  "form-control-name": {
    id: "form-control-name",
    title: "Form Control Accessible Name",
    description:
      "Form controls must have accessible names so assistive technologies can identify their purpose.",
    remediation:
      "Associate form inputs with descriptive <label> elements using for and id, wrap controls inside labels, or use an appropriate accessible naming mechanism such as aria-label or aria-labelledby. Do not rely on placeholder text as the only label.",
    category: "Forms",
    severity: "error",
    wcagCriteria: ["4.1.2"],
  },
  "button-name": {
    id: "button-name",
    title: "Button Accessible Name",
    description:
      "Buttons must have accessible names that communicate their function to assistive technology users.",
    remediation:
      "Add descriptive text inside the button or supply an accessible name using aria-label or aria-labelledby. Icon-only buttons must also have an accessible name.",
    category: "Controls",
    severity: "error",
    wcagCriteria: ["4.1.2"],
  },
  "link-name": {
    id: "link-name",
    title: "Link Accessible Name",
    description:
      "Links must have accessible names so users of assistive technologies can identify them and understand their purpose.",
    remediation:
      "Provide descriptive link text or an appropriate accessible name using aria-label or aria-labelledby. Image-only links must have an accessible text alternative.",
    category: "Navigation",
    severity: "error",
    wcagCriteria: ["2.4.4", "4.1.2"],
  },
  "document-language": {
    id: "document-language",
    title: "Document Language",
    description:
      "Web pages must declare their default language so assistive technologies can interpret and pronounce content correctly.",
    remediation:
      'Specify the primary language using the lang attribute on the root <html> element, such as lang="en" or lang="fr".',
    category: "Language",
    severity: "error",
    wcagCriteria: ["3.1.1"],
  },
  "iframe-name": {
    id: "iframe-name",
    title: "iframe Accessible Name",
    description:
      "Embedded frames must have accessible names that identify their content or purpose, allowing assistive technology users to distinguish between frames.",
    remediation:
      "Provide a descriptive title attribute on the <iframe> element. An appropriate ARIA accessible naming mechanism may also be used.",
    category: "Embedded Content",
    severity: "error",
    wcagCriteria: ["4.1.2"],
  },
  [INLINE_TEXT_CONTRAST_RULE_ID]: {
    id: INLINE_TEXT_CONTRAST_RULE_ID,
    title: "Inline Text Contrast Review",
    description: "Measures declared inline colours for WCAG 1.4.3 (Level AA) review.",
    remediation:
      "Check the rendered colours, text size, and weight. WCAG 1.4.3 generally requires 4.5:1 for normal text and 3:1 for large text.",
    category: "Contrast",
    severity: "warning",
    wcagCriteria: ["1.4.3"],
  },

  // --- Expanded AODA / WCAG 2.0 & 2.2 Rules ---

  "document-title": {
    id: "document-title",
    title: "Document Title",
    description:
      "Web pages must have a non-empty <title> element that describes the page topic or purpose.",
    remediation:
      "Add a descriptive <title> element inside the <head> section of the document.",
    category: "Structure",
    severity: "error",
    wcagCriteria: ["2.4.2"],
  },
  "heading-order": {
    id: "heading-order",
    title: "Heading Hierarchy Order",
    description:
      "Heading levels should increase sequentially without skipping levels (e.g., jumping from <h1> to <h3>) so screen reader users can navigate the document outline.",
    remediation:
      "Use sequential heading levels (<h1> through <h6>) to reflect content structure rather than styling.",
    category: "Structure",
    severity: "warning",
    wcagCriteria: ["1.3.1", "2.4.6"],
  },
  "empty-heading": {
    id: "empty-heading",
    title: "Empty Heading",
    description:
      "Headings must contain discernible text so assistive technology users can understand the section they introduce.",
    remediation:
      "Add descriptive text inside the heading element, provide an aria-label, or remove the empty heading tag.",
    category: "Structure",
    severity: "error",
    wcagCriteria: ["1.3.1", "2.4.6"],
  },
  "landmark-main": {
    id: "landmark-main",
    title: "Main Landmark Missing",
    description:
      "Pages should have a <main> landmark (or role=\"main\") so keyboard and screen reader users can jump directly to primary content.",
    remediation:
      'Wrap the primary page content in a single <main> element or add role="main" to the main content container.',
    category: "Navigation",
    severity: "warning",
    wcagCriteria: ["1.3.1", "2.4.1"],
  },
  "clickable-non-interactive": {
    id: "clickable-non-interactive",
    title: "Keyboard-Inaccessible Click Handler",
    description:
      "Non-interactive elements (such as <div> or <span>) with click handlers are not reachable or activatable via keyboard by default.",
    remediation:
      'Use a native <button type="button"> or <a href="..."> element instead, or add tabindex="0", an appropriate role (e.g., role="button"), and Enter/Space key handling.',
    category: "Keyboard",
    severity: "error",
    wcagCriteria: ["2.1.1", "4.1.2"],
  },
  "tabindex-positive": {
    id: "tabindex-positive",
    title: "Positive tabindex Value",
    description:
      "Using a tabindex greater than 0 disrupts the natural keyboard focus order and creates confusing navigation.",
    remediation:
      'Remove positive tabindex values and rely on logical DOM order. Use tabindex="0" to include an element in tab order or tabindex="-1" for programmatic focus.',
    category: "Keyboard",
    severity: "warning",
    wcagCriteria: ["2.4.3"],
  },
  "duplicate-id": {
    id: "duplicate-id",
    title: "Duplicate Element ID",
    description:
      "ID attributes must be unique within a document; duplicates break <label for>, aria-labelledby, and aria-describedby associations.",
    remediation:
      "Ensure every id attribute value in the document is unique.",
    category: "Structure",
    severity: "error",
    wcagCriteria: ["4.1.1", "4.1.2"],
  },
  "table-headers": {
    id: "table-headers",
    title: "Data Table Missing Headers",
    description:
      "Data tables must use <th> elements (with scope attributes where appropriate) so screen readers can associate cells with their headers.",
    remediation:
      'Use <th scope="col"> or <th scope="row"> for header cells in data tables, or add role="presentation" if the table is used solely for layout.',
    category: "Tables",
    severity: "error",
    wcagCriteria: ["1.3.1"],
  },
  "aria-hidden-focusable": {
    id: "aria-hidden-focusable",
    title: "Focusable Element Hidden from Assistive Tech",
    description:
      'Elements with aria-hidden="true" must not be focusable or contain focusable descendants, as this traps keyboard users in silent controls.',
    remediation:
      'Remove aria-hidden="true" from focusable elements, or add tabindex="-1" and disabled where appropriate.',
    category: "Keyboard",
    severity: "error",
    wcagCriteria: ["1.3.1", "4.1.2"],
  },
  "media-captions": {
    id: "media-captions",
    title: "Video Missing Captions Track",
    description:
      "Prerecorded video content must include synchronized captions for users who are deaf or hard of hearing.",
    remediation:
      'Add a <track kind="captions" src="..." srclang="en" label="English"> element inside the <video> tag.',
    category: "Media",
    severity: "error",
    wcagCriteria: ["1.2.2"],
  },
  "meta-viewport-zoom": {
    id: "meta-viewport-zoom",
    title: "Viewport Disables Text Zoom",
    description:
      "Disabling pinch-to-zoom via user-scalable=no or a low maximum-scale prevents low-vision users from resizing text up to 200%.",
    remediation:
      'Remove user-scalable="no" and ensure maximum-scale is omitted or at least 2.0 in <meta name="viewport">.',
    category: "Contrast",
    severity: "error",
    wcagCriteria: ["1.4.4"],
  },
};

export function getRule(id: string): AccessibilityRule | undefined {
  return accessibilityRules[id];
}