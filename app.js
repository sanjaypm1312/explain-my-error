const samples = {
  python: `Traceback (most recent call last):
  File "/app/services/report.py", line 42, in generate
    summary = build_summary(rows)
  File "/app/services/report.py", line 18, in build_summary
    average = total / count
ZeroDivisionError: division by zero`,
  java: `Exception in thread "main" java.lang.NullPointerException: Cannot invoke "User.getName()" because "user" is null
    at com.acme.app.ProfileService.format(ProfileService.java:27)
    at com.acme.app.ProfileController.show(ProfileController.java:14)
    at com.acme.app.App.main(App.java:8)`,
  javascript: `TypeError: Cannot read properties of undefined (reading 'name')
    at renderUser (/app/components/profile.js:42:19)
    at processUser (/app/components/profile.js:18:7)
    at /app/main.js:9:3`
};

const state = { language: "python", frames: [], explanation: null };
const input = document.querySelector("#trace-input");
const timeline = document.querySelector("#timeline");
const explanation = document.querySelector("#explanation");
const languagePill = document.querySelector("#language-pill");
const analyzeButton = document.querySelector("#analyze-button");
const copyReportButton = document.querySelector("#copy-report");
const toast = document.querySelector("#toast");

const explanations = {
  python: {
    title: "ZeroDivisionError",
    what: "The program attempted to divide by a value that is zero. In this trace, build_summary receives an empty count and then evaluates total / count.",
    fix: "Guard the division with a count check, or provide a sensible default for empty collections."
  },
  java: {
    title: "NullPointerException",
    what: "The code called getName() on a user reference that is null. The failure occurs while formatting a profile.",
    fix: "Verify that user is present before calling methods, or return a clear not-found response."
  },
  javascript: {
    title: "TypeError",
    what: "The code tried to read a name property from an undefined value. The failing access occurs while rendering the profile.",
    fix: "Check that the profile object exists and contains the expected properties before rendering it."
  }
};

function detectLanguage(text) {
  if (/Traceback \(most recent call last\)|ZeroDivisionError|File ".*", line \d+/.test(text)) return "python";
  if (/Exception in thread|java\.[\w.]+Exception|at [\w.$]+\([^)]*\.java:\d+\)/.test(text)) return "java";
  if (/TypeError:|at .+\(.+\.js:\d+:\d+\)|node_modules/.test(text)) return "javascript";
  return "unknown";
}

function parsePython(text) {
  const frames = [];
  const framePattern = /File "([^"]+)", line (\d+), in (\w+)\n\s+(.+)/g;
  let match;
  while ((match = framePattern.exec(text))) {
    frames.push({ file: match[1], line: match[2], function: match[3], code: match[4].trim() });
  }
  const error = text.match(/([A-Za-z]+Error): (.+)$/m);
  return { frames, error: error ? `${error[1]}: ${error[2]}` : "Python exception" };
}

function parseJava(text) {
  const frames = [];
  const framePattern = /at ([\w.$]+)\(([^:)]+):(\d+)\)/g;
  let match;
  while ((match = framePattern.exec(text))) {
    const parts = match[1].split(".");
    frames.push({ file: match[2], line: match[3], function: parts.at(-1), code: `calling ${parts.slice(-2).join(".")}` });
  }
  const error = text.match(/(java\.[\w.]+(?:Exception|Error)): (.+)$/m);
  return { frames, error: error ? `${error[1].split(".").at(-1)}: ${error[2]}` : "Java exception" };
}

function parseJavaScript(text) {
  const frames = [];
  const framePattern = /at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?/g;
  let match;
  while ((match = framePattern.exec(text))) {
    frames.push({
      file: match[2],
      line: match[3],
      function: match[1] || "(anonymous)",
      code: `at ${match[2]}:${match[3]}:${match[4]}`
    });
  }
  const error = text.match(/(TypeError|ReferenceError|SyntaxError|RangeError): (.+)$/m);
  return { frames, error: error ? `${error[1]}: ${error[2]}` : "JavaScript exception" };
}

function parseTrace(text) {
  const language = detectLanguage(text);
  if (language === "python") return { language, ...parsePython(text), explanation: explanations.python };
  if (language === "java") return { language, ...parseJava(text), explanation: explanations.java };
  if (language === "javascript") return { language, ...parseJavaScript(text), explanation: explanations.javascript };
  return { language: "unknown", frames: [], error: "Trace format not recognized", explanation: null };
}

function renderTimeline(result) {
  timeline.replaceChildren();
  if (!result.frames.length) {
    const empty = document.createElement("p");
    empty.textContent = "No stack frames found. Try one of the sample traces or check the format.";
    empty.style.color = "#a1a1aa";
    timeline.append(empty);
    return;
  }

  result.frames.forEach((frame, index) => {
    const item = document.createElement("div");
    item.className = `timeline-frame${index === result.frames.length - 1 ? " crash" : ""}`;
    const node = document.createElement("span");
    node.className = "timeline-node";
    const card = document.createElement("div");
    card.className = "frame-card";

    if (index === result.frames.length - 1) {
      const label = document.createElement("span");
      label.className = "crash-label";
      label.textContent = "Crash point";
      card.append(label);
    }

    const location = document.createElement("p");
    location.className = "frame-location";
    location.textContent = `${frame.file}:${frame.line}`;
    const fn = document.createElement("p");
    fn.className = "frame-function";
    fn.textContent = frame.function;
    const code = document.createElement("p");
    code.className = "frame-code";
    code.textContent = frame.code;
    card.append(location, fn, code);
    item.append(node, card);
    timeline.append(item);
  });

  requestAnimationFrame(() => {
    timeline.querySelectorAll(".timeline-frame").forEach((item, index) => {
      setTimeout(() => item.classList.add("visible"), index * 70);
    });
  });
}

function renderExplanation(result) {
  explanation.replaceChildren();
  if (!result.explanation) {
    explanation.textContent = "A plain-English explanation is available for recognized Python, Java, and JavaScript exceptions.";
    return;
  }
  const whatTitle = document.createElement("h4");
  whatTitle.textContent = "What happened?";
  const what = document.createElement("p");
  what.textContent = result.explanation.what;
  const fixTitle = document.createElement("h4");
  fixTitle.textContent = "How to fix it";
  const fix = document.createElement("p");
  fix.textContent = result.explanation.fix;
  explanation.append(whatTitle, what, fixTitle, fix);
}

function analyze(animatePill = true) {
  const result = parseTrace(input.value);
  state.language = result.language;
  state.frames = result.frames;
  state.explanation = result.explanation;
  languagePill.textContent = result.language === "unknown" ? "UNKNOWN" : result.language.toUpperCase();
  if (animatePill) {
    languagePill.classList.add("pulse");
    setTimeout(() => languagePill.classList.remove("pulse"), 220);
  }
  renderTimeline(result);
  renderExplanation(result);
}

function selectSample(name) {
  input.value = samples[name];
  document.querySelectorAll(".sample-button").forEach((button) => {
    button.classList.toggle("active", button.dataset.sample === name);
  });
  analyze();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2200);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const helper = document.createElement("textarea");
    helper.value = text;
    document.body.append(helper);
    helper.select();
    document.execCommand("copy");
    helper.remove();
  }
}

copyReportButton.addEventListener("click", async () => {
  const result = parseTrace(input.value);
  const frameReport = result.frames.map((frame, index) =>
    `${index + 1}. ${frame.file}:${frame.line} — ${frame.function}\n   \`${frame.code}\``
  ).join("\n");
  const report = `# Explain My Error Report\n\n**Language:** ${result.language}\n**Exception:** ${result.error}\n\n## Call Stack\n${frameReport || "No frames detected."}\n\n## What happened?\n${result.explanation?.what || "Not available."}\n\n## How to fix it\n${result.explanation?.fix || "Not available."}`;
  await copyText(report);
  copyReportButton.textContent = "Copied ✓";
  showToast("Markdown report copied");
  setTimeout(() => { copyReportButton.textContent = "Copy report"; }, 1800);
});

analyzeButton.addEventListener("click", () => analyze());
input.addEventListener("input", () => {
  const language = detectLanguage(input.value);
  languagePill.textContent = language === "unknown" ? "AUTO-DETECT" : language.toUpperCase();
  if (language !== "unknown") {
    languagePill.classList.add("pulse");
    setTimeout(() => languagePill.classList.remove("pulse"), 220);
  }
});
input.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") analyze();
});
document.querySelectorAll(".sample-button").forEach((button) => {
  button.addEventListener("click", () => selectSample(button.dataset.sample));
});

document.querySelector("#year").textContent = new Date().getFullYear();
selectSample("python");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const revealElements = document.querySelectorAll(".reveal");
if (reducedMotion) {
  revealElements.forEach((element) => element.classList.add("visible"));
} else {
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  revealElements.forEach((element, index) => {
    element.style.transitionDelay = `${Math.min(index % 6, 5) * 70}ms`;
    revealObserver.observe(element);
  });
}

const progress = document.querySelector(".page-progress span");
function updateScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  progress.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
}
window.addEventListener("scroll", updateScroll, { passive: true });
updateScroll();

function initHeroCanvas() {
  const canvas = document.querySelector("#hero-canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) return;

  const vertexShader = gl.createShader(gl.VERTEX_SHADER);
  gl.shaderSource(vertexShader, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      uv = position * 0.5 + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `);
  gl.compileShader(vertexShader);

  const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(fragmentShader, `
    precision mediump float;
    varying vec2 uv;
    uniform float time;
    uniform vec2 mouse;
    float line(float coord, float width) {
      return 1.0 - smoothstep(0.0, width, abs(fract(coord) - 0.5));
    }
    void main() {
      vec2 p = uv - 0.5;
      p += mouse * 0.07;
      float grid = max(line(p.x * 18.0 + sin(p.y * 8.0 + time) * 0.08, 0.025),
                       line(p.y * 12.0 + cos(p.x * 7.0 - time) * 0.05, 0.025));
      float packet = pow(max(0.0, 1.0 - length(p - vec2(sin(time * 0.35) * 0.16, cos(time * 0.28) * 0.12))), 12.0);
      float alpha = grid * 0.16 + packet * 0.8;
      gl_FragColor = vec4(0.023529, 0.701961, 0.831373, alpha);
    }
  `);
  gl.compileShader(fragmentShader);
  const program = gl.createProgram();
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "position");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const timeLocation = gl.getUniformLocation(program, "time");
  const mouseLocation = gl.getUniformLocation(program, "mouse");
  let mouse = { x: 0, y: 0 };
  let target = { x: 0, y: 0 };

  window.addEventListener("pointermove", (event) => {
    target.x = (event.clientX / window.innerWidth - 0.5) * 2;
    target.y = (event.clientY / window.innerHeight - 0.5) * -2;
  }, { passive: true });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(canvas.clientWidth * dpr);
    canvas.height = Math.floor(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  window.addEventListener("resize", resize);
  resize();

  function frame(time) {
    mouse.x += (target.x - mouse.x) * 0.06;
    mouse.y += (target.y - mouse.y) * 0.06;
    gl.uniform1f(timeLocation, time * 0.001);
    gl.uniform2f(mouseLocation, mouse.x, mouse.y);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

initHeroCanvas();
