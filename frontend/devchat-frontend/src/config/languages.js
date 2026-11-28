export const LANGUAGES = [
  {
    value: "python",
    label: "Python",
    short: "PY",
    monacoLang: "python",
    runtimeHint: "Python 3.10 with numpy, pandas, matplotlib, scipy, and scikit-learn",
  },
  {
    value: "javascript",
    label: "JavaScript",
    short: "JS",
    monacoLang: "javascript",
    runtimeHint: "JavaScript (Node.js)",
  },
  {
    value: "typescript",
    label: "TypeScript",
    short: "TS",
    monacoLang: "typescript",
    runtimeHint: "TypeScript (ts-node)",
  },
  {
    value: "java",
    label: "Java",
    short: "JAVA",
    monacoLang: "java",
    runtimeHint: "Java (entry class: public class Main)",
  },
  {
    value: "c",
    label: "C",
    short: "C",
    monacoLang: "c",
    runtimeHint: "C (GCC)",
  },
  {
    value: "cpp",
    label: "C++",
    short: "C++",
    monacoLang: "cpp",
    runtimeHint: "C++ (C++17)",
  },
  {
    value: "go",
    label: "Go",
    short: "GO",
    monacoLang: "go",
    runtimeHint: "Go",
  },
  {
    value: "rust",
    label: "Rust",
    short: "RS",
    monacoLang: "rust",
    runtimeHint: "Rust",
  },
];

export const DEFAULT_LANGUAGE = "python";

export const STARTER_CODE = {
  python: 'print("Hello, World!")',
  javascript: 'console.log("Hello, World!");',
  typescript: 'const msg: string = "Hello, World!";\nconsole.log(msg);',
  java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello, World!");\n  }\n}',
  c: '#include <stdio.h>\n\nint main() {\n  printf("Hello, World!\\n");\n  return 0;\n}',
  cpp: '#include <iostream>\n\nint main() {\n  std::cout << "Hello, World!" << std::endl;\n  return 0;\n}',
  go: 'package main\n\nimport "fmt"\n\nfunc main() {\n  fmt.Println("Hello, World!")\n}',
  rust: 'fn main() {\n  println!("Hello, World!");\n}',
};

export function getLanguageMeta(language) {
  return LANGUAGES.find((item) => item.value === language) || LANGUAGES[0];
}
