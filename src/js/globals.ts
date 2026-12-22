// JavaScript で、作らなくても使える名前（言語・ブラウザ・Node.js・よく使うライブラリ）。
// 「まだ作っていない名前」のチェックと、つづりのまちがいの候補に使う

const words = (s: string) => s.split(/\s+/).filter(Boolean);

/** 言語そのもの（どこでも使える） */
export const ES_GLOBALS = new Set(
  words(`
  globalThis Infinity NaN undefined eval isFinite isNaN parseFloat parseInt decodeURI decodeURIComponent encodeURI encodeURIComponent
  escape unescape Object Function Boolean Symbol Error AggregateError EvalError RangeError ReferenceError SyntaxError TypeError URIError
  SuppressedError DisposableStack AsyncDisposableStack
  Number BigInt Math Date String RegExp Array Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array
  Float16Array Float32Array Float64Array BigInt64Array BigUint64Array Map Set WeakMap WeakSet WeakRef FinalizationRegistry ArrayBuffer
  SharedArrayBuffer DataView Atomics JSON Promise Proxy Reflect Intl Iterator AsyncIterator Temporal WebAssembly
  structuredClone queueMicrotask setTimeout clearTimeout setInterval clearInterval console
  TextEncoder TextDecoder URL URLSearchParams AbortController AbortSignal Blob File FormData Headers Request Response fetch
  crypto performance EventTarget Event CustomEvent MessageChannel MessagePort BroadcastChannel atob btoa
  `),
);

/** ブラウザだけ */
export const BROWSER_GLOBALS = new Set(
  words(`
  window self document navigator location history screen alert confirm prompt print open close stop focus blur postMessage
  localStorage sessionStorage indexedDB caches requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback
  getComputedStyle matchMedia scrollTo scrollBy scroll innerWidth innerHeight outerWidth outerHeight scrollX scrollY pageXOffset
  pageYOffset devicePixelRatio screenX screenY screenLeft screenTop frames parent top opener frameElement length name status
  customElements visualViewport isSecureContext origin event external reportError getSelection createImageBitmap speechSynthesis
  Image Audio Option XMLHttpRequest WebSocket Worker SharedWorker ServiceWorker EventSource DOMParser XMLSerializer
  MutationObserver IntersectionObserver ResizeObserver PerformanceObserver ReportingObserver FileReader FileList ImageData ImageBitmap
  OffscreenCanvas Path2D CanvasRenderingContext2D CanvasGradient CanvasPattern WebGLRenderingContext WebGL2RenderingContext
  AudioContext OfflineAudioContext OscillatorNode GainNode AudioBuffer AnalyserNode MediaStream MediaRecorder MediaSource
  SpeechSynthesisUtterance SpeechRecognition webkitSpeechRecognition Notification DOMRect DOMPoint DOMMatrix Range Selection
  Node Element HTMLElement SVGElement Document DocumentFragment ShadowRoot Text Comment Attr NodeList HTMLCollection DOMTokenList
  KeyboardEvent MouseEvent PointerEvent TouchEvent WheelEvent FocusEvent InputEvent UIEvent DragEvent ClipboardEvent SubmitEvent
  AnimationEvent TransitionEvent ProgressEvent ErrorEvent StorageEvent PopStateEvent HashChangeEvent PageTransitionEvent
  CSS CSSStyleSheet CSSStyleDeclaration StyleSheet Animation KeyframeEffect ClipboardItem Clipboard Geolocation GeolocationPosition
  HTMLDivElement HTMLSpanElement HTMLInputElement HTMLButtonElement HTMLCanvasElement HTMLImageElement HTMLAudioElement
  HTMLVideoElement HTMLMediaElement HTMLFormElement HTMLSelectElement HTMLOptionElement HTMLTextAreaElement HTMLAnchorElement
  HTMLParagraphElement HTMLHeadingElement HTMLUListElement HTMLOListElement HTMLLIElement HTMLTableElement HTMLTableRowElement
  HTMLTableCellElement HTMLLabelElement HTMLBodyElement HTMLDocument HTMLTemplateElement HTMLDialogElement HTMLIFrameElement
  HTMLScriptElement HTMLStyleElement HTMLLinkElement HTMLMetaElement HTMLPreElement HTMLProgressElement HTMLMeterElement
  HTMLDetailsElement HTMLSlotElement Gamepad GamepadEvent DeviceOrientationEvent DeviceMotionEvent Touch TouchList
  IDBDatabase IDBTransaction IDBKeyRange ReadableStream WritableStream TransformStream CompressionStream DecompressionStream
  onload onunload onbeforeunload onresize onscroll onclick ondblclick onkeydown onkeyup onkeypress onmousedown onmouseup onmousemove
  onmouseover onmouseout onwheel onfocus onblur oninput onchange onsubmit onerror onmessage onpopstate onhashchange ontouchstart
  ontouchmove ontouchend onpointerdown onpointermove onpointerup oncontextmenu ondragstart ondragover ondrop onanimationend
  ontransitionend onstorage onvisibilitychange
  `),
);

/** Node.js だけ */
export const NODE_GLOBALS = new Set(
  words(`
  require module exports __dirname __filename process Buffer global setImmediate clearImmediate navigator WebSocket
  `),
);

/** Web Worker */
export const WORKER_GLOBALS = new Set(words(`self importScripts postMessage onmessage close`));

/** CDN などで読み込む、よく使うライブラリ（読み込んでいるかは分からないので、ここにあれば「ない」とは言わない） */
export const LIBRARY_GLOBALS = new Set(
  words(`
  $ jQuery _ THREE p5 Chart Vue React ReactDOM gsap ScrollTrigger Draggable Matter Phaser PIXI Tone ml5 L d3 axios dayjs moment luxon
  Swal bootstrap firebase tf io Babel marked hljs Prism anime Konva fabric paper createjs Two Howl Howler Hammer Sortable Alpine htmx
  math Plotly echarts Highcharts mapboxgl google gapi confetti AOS Swiper Typed lottie Stats dat lil GUI CANNON OIMO Ammo Zdog
  Rx rxjs Immutable Handlebars Mustache ejs Pusher Peer Quill tinymce CodeMirror monaco ace Cropper Fuse ScrollReveal Isotope Masonry
  Packery Popper tippy Tippy noUiSlider flatpickr Pikaday Choices Cleave IMask SignaturePad html2canvas jsPDF Papa XLSX JSZip saveAs
  QRCode JsBarcode Shepherd introJs Driver anychart ApexCharts Chartist Raphael Snap SVG Vivus Lenis Barba Splitting Granim particlesJS
  tsParticles Phaser ReactRouterDOM Redux ReactRedux styled emotion Framer Motion TWEEN Kontra kaboom k Pixi
  `),
);

/** p5.js（グローバルモード）の名前。setup・draw があるときに使う */
export const P5_GLOBALS = new Set(
  words(`
  setup draw preload windowResized mousePressed mouseReleased mouseClicked mouseDragged mouseMoved mouseWheel doubleClicked keyPressed
  keyReleased keyTyped touchStarted touchMoved touchEnded deviceMoved deviceTurned deviceShaken
  createCanvas resizeCanvas noCanvas createGraphics background clear fill noFill stroke noStroke strokeWeight strokeCap strokeJoin
  rect square ellipse circle line point triangle quad arc bezier curve beginShape endShape vertex curveVertex bezierVertex
  quadraticVertex beginContour endContour text textSize textAlign textFont textStyle textWidth textLeading textAscent textDescent
  loadFont loadImage image imageMode tint noTint loadPixels updatePixels pixels get set copy filter blend blendMode
  width height windowWidth windowHeight displayWidth displayHeight mouseX mouseY pmouseX pmouseY winMouseX winMouseY movedX movedY
  mouseIsPressed mouseButton key keyCode keyIsPressed keyIsDown frameCount frameRate deltaTime focused touches millis second minute
  hour day month year random randomSeed randomGaussian noise noiseSeed noiseDetail map constrain dist lerp mag norm sq sqrt pow abs
  floor ceil round min max exp log sin cos tan asin acos atan atan2 degrees radians angleMode int float str boolean byte char unchar
  hex unhex nf nfc nfp nfs split splitTokens join trim match matchAll shuffle append arrayCopy concat reverse shorten sort splice subset
  color colorMode red green blue alpha hue saturation brightness lightness lerpColor push pop translate rotate rotateX rotateY rotateZ
  scale shearX shearY applyMatrix resetMatrix noLoop loop isLooping redraw cursor noCursor fullscreen pixelDensity displayDensity
  smooth noSmooth rectMode ellipseMode createVector createButton createSlider createInput createP createDiv createSpan createImg
  createA createCheckbox createSelect createRadio createColorPicker createFileInput createCapture createVideo createAudio select
  selectAll removeElements loadSound loadJSON loadStrings loadTable loadXML loadBytes httpGet httpPost save saveCanvas saveFrames
  saveJSON saveStrings print frameRate getURL getURLParams storeItem getItem clearStorage removeItem
  box sphere plane cylinder cone torus ellipsoid normalMaterial ambientMaterial specularMaterial emissiveMaterial shininess texture
  textureMode textureWrap orbitControl camera perspective ortho frustum createCamera ambientLight directionalLight pointLight spotLight
  lights noLights model loadModel createShader loadShader shader resetShader
  PI TWO_PI HALF_PI QUARTER_PI TAU DEGREES RADIANS RGB HSB HSL CENTER CORNER CORNERS RADIUS LEFT RIGHT TOP BOTTOM BASELINE CLOSE
  OPEN CHORD PIE POINTS LINES TRIANGLES TRIANGLE_FAN TRIANGLE_STRIP QUADS QUAD_STRIP ROUND SQUARE PROJECT MITER BEVEL NORMAL ITALIC
  BOLD BOLDITALIC WORD CHAR LEFT_ARROW RIGHT_ARROW UP_ARROW DOWN_ARROW ENTER RETURN BACKSPACE DELETE ESCAPE SHIFT CONTROL OPTION ALT
  TAB P2D WEBGL VIDEO AUDIO ARROW CROSS HAND MOVE TEXT WAIT GRAY INVERT THRESHOLD POSTERIZE BLUR ERODE DILATE OPAQUE BLEND ADD
  DARKEST LIGHTEST DIFFERENCE EXCLUSION MULTIPLY SCREEN REPLACE OVERLAY HARD_LIGHT SOFT_LIGHT DODGE BURN LANDSCAPE PORTRAIT
  `),
);

/** そのまま書いても動く名前（このファイルに合わせて選ぶ） */
export function knownGlobals(opts: { p5: boolean }): Set<string> {
  const all = new Set<string>([...ES_GLOBALS, ...BROWSER_GLOBALS, ...NODE_GLOBALS, ...WORKER_GLOBALS, ...LIBRARY_GLOBALS]);
  if (opts.p5) for (const n of P5_GLOBALS) all.add(n);
  return all;
}

/** ブラウザでしか使えないもの（Node.js で動かすとエラーになる） */
export const BROWSER_ONLY = new Set(
  words(`
  window document alert confirm prompt localStorage sessionStorage location history navigator requestAnimationFrame
  cancelAnimationFrame getComputedStyle matchMedia innerWidth innerHeight Image Audio XMLHttpRequest
  `),
);

/** Node.js でしか使えないもの（ブラウザで動かすとエラーになる） */
export const NODE_ONLY = new Set(words(`require module exports __dirname __filename process Buffer global setImmediate`));
