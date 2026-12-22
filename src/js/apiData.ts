// JavaScript の組み込みの道具（メソッド・プロパティ）の一覧と、やさしい日本語の説明。
// 候補の一覧（arr. と打ったとき）・マウスを乗せたときの説明・つづりのまちがいの見つけ方に使う。
//
// 書き方：
//   @型の名前                 … ここから下はその型のもの（static は「Array.」のように型から呼ぶもの）
//   名前(引数) -> 戻り値の型 | 説明   … メソッド（戻り値の型はなくてもよい）
//   名前 -> 型 | 説明                 … プロパティ
// 型の名前：Array String Number Boolean Object Function Map Set Promise Date RegExp Element ClassList Style Event
//           Response Context2D NodeList Storage URL URLSearchParams FormData Error Interface Stream Any など

const DATA = String.raw`
@Array
at(index) -> Any | index 番目の要素（-1 で最後、-2 で最後から 2 つ目）
concat(...items) -> Array | 後ろに items をつないだ新しい配列（元は変わらない）
copyWithin(target, start, end) -> Array | 配列の中の一部を、別の場所に写す
entries() -> Iterator | [番号, 値] の組を順に取り出すもの
every(fn) -> Boolean | すべての要素で fn が true になるか
fill(value, start, end) -> Array | value で埋める（元の配列が変わる）
filter(fn) -> Array | fn が true になる要素だけを集めた新しい配列
find(fn) -> Any | fn が true になる最初の要素（なければ undefined）
findIndex(fn) -> Number | fn が true になる最初の番号（なければ -1）
findLast(fn) -> Any | fn が true になる最後の要素
findLastIndex(fn) -> Number | fn が true になる最後の番号（なければ -1）
flat(depth) -> Array | 入れ子の配列を平らにした新しい配列
flatMap(fn) -> Array | map したあと 1 段だけ平らにした配列
forEach(fn) -> Void | 要素を 1 つずつ fn に渡す（戻り値はない）
includes(value) -> Boolean | value が入っているか
indexOf(value) -> Number | value がある番号（なければ -1）
join(separator) -> String | 要素を separator でつないだ文字（省くと「,」）
keys() -> Iterator | 番号を順に取り出すもの
lastIndexOf(value) -> Number | value が最後にある番号（なければ -1）
length -> Number | 要素の数
map(fn) -> Array | 要素を 1 つずつ fn で変えた新しい配列
pop() -> Any | 最後の要素を取り出す（元の配列から消える）
push(...items) -> Number | 最後に items を足す（戻り値は新しい長さ）
reduce(fn, initial) -> Any | 要素を左から順に fn でまとめて 1 つの値にする（合計など）
reduceRight(fn, initial) -> Any | 右から順にまとめる
reverse() -> Array | 順番を逆にする（元の配列が変わる）
shift() -> Any | 最初の要素を取り出す（元の配列から消える）
slice(start, end) -> Array | start 番目から end 番目の手前までを取り出した新しい配列
some(fn) -> Boolean | fn が true になる要素が 1 つでもあるか
sort(compareFn) -> Array | 並べかえる（元が変わる）。数は sort((a, b) => a - b)
splice(start, deleteCount, ...items) -> Array | start 番目から deleteCount 個を消して items を入れる（元が変わる）
toLocaleString() -> String | 地域に合った書き方の文字にする
toReversed() -> Array | 順番を逆にした新しい配列（元は変わらない）
toSorted(compareFn) -> Array | 並べかえた新しい配列（元は変わらない）
toSpliced(start, deleteCount, ...items) -> Array | splice した新しい配列（元は変わらない）
toString() -> String | 「,」でつないだ文字にする
unshift(...items) -> Number | 先頭に items を足す（戻り値は新しい長さ）
values() -> Iterator | 値を順に取り出すもの
with(index, value) -> Array | index 番目だけ value にした新しい配列

@Array.static
from(arrayLike, mapFn) -> Array | 文字・Set・NodeList などから配列を作る。Array.from({ length: 5 }, (_, i) => i) で 0〜4
isArray(value) -> Boolean | value が配列か
of(...items) -> Array | items を並べた配列を作る
fromAsync(items) -> Promise | 非同期のものから配列を作る

@String
at(index) -> String | index 番目の文字（-1 で最後）
charAt(index) -> String | index 番目の文字
charCodeAt(index) -> Number | index 番目の文字の番号（文字コード）
codePointAt(index) -> Number | index 番目の文字のコードポイント
concat(...strings) -> String | 後ろにつないだ文字
endsWith(search) -> Boolean | search で終わるか
includes(search) -> Boolean | search が入っているか
indexOf(search) -> Number | search がある位置（なければ -1）
isWellFormed() -> Boolean | 文字として正しいか
lastIndexOf(search) -> Number | search が最後にある位置（なければ -1）
length -> Number | 文字数
localeCompare(other) -> Number | 辞書の順で比べる（前なら負・同じなら 0・後ろなら正）
match(regexp) -> Array | 正規表現に合った部分
matchAll(regexp) -> Iterator | 正規表現に合った部分を全部
normalize(form) -> String | 文字の形をそろえる（濁点など）
padEnd(length, pad) -> String | length 文字になるまで後ろを pad で埋める
padStart(length, pad) -> String | length 文字になるまで前を pad で埋める（"5".padStart(2, "0") → "05"）
repeat(count) -> String | count 回くり返した文字
replace(pattern, replacement) -> String | 最初に見つけた pattern を replacement に置きかえた文字
replaceAll(pattern, replacement) -> String | 見つけた pattern をすべて置きかえた文字
search(regexp) -> Number | 正規表現に合った位置（なければ -1）
slice(start, end) -> String | start 文字目から end 文字目の手前までの文字
split(separator, limit) -> Array | separator で区切った配列（"" なら 1 文字ずつ）
startsWith(search) -> Boolean | search で始まるか
substring(start, end) -> String | start 文字目から end 文字目の手前までの文字
toLocaleLowerCase() -> String | 小文字にした文字
toLocaleUpperCase() -> String | 大文字にした文字
toLowerCase() -> String | 小文字にした文字
toString() -> String | 文字そのもの
toUpperCase() -> String | 大文字にした文字
toWellFormed() -> String | 正しくない文字を置きかえた文字
trim() -> String | 前後の空白・改行を取り除いた文字
trimEnd() -> String | 後ろの空白を取り除いた文字
trimStart() -> String | 前の空白を取り除いた文字
valueOf() -> String | 文字そのもの

@String.static
fromCharCode(...codes) -> String | 文字コードから文字を作る
fromCodePoint(...points) -> String | コードポイントから文字を作る
raw(strings, ...values) -> String | \ をそのままにしたテンプレート文字

@Number
toExponential(digits) -> String | 1.23e+5 のような書き方の文字
toFixed(digits) -> String | 小数第 digits 位までの文字（四捨五入。(3.14159).toFixed(2) → "3.14"）
toLocaleString(locale) -> String | 3 けたごとに「,」を入れた文字（1234567 → "1,234,567"）
toPrecision(digits) -> String | 全体で digits けたにした文字
toString(radix) -> String | 文字にする（radix 進数にもできる。(255).toString(16) → "ff"）
valueOf() -> Number | 数そのもの

@Number.static
EPSILON -> Number | 小数の計算の誤差の目安
MAX_SAFE_INTEGER -> Number | 正しく扱えるいちばん大きい整数（9007199254740991）
MAX_VALUE -> Number | いちばん大きい数
MIN_SAFE_INTEGER -> Number | 正しく扱えるいちばん小さい整数
MIN_VALUE -> Number | 0 よりは大きい、いちばん小さい数
NaN -> Number | 数ではない値
NEGATIVE_INFINITY -> Number | マイナスの無限大
POSITIVE_INFINITY -> Number | 無限大
isFinite(value) -> Boolean | ふつうの数か（無限大・NaN でない）
isInteger(value) -> Boolean | 整数か
isNaN(value) -> Boolean | NaN か
isSafeInteger(value) -> Boolean | 正しく扱える整数か
parseFloat(text) -> Number | 文字を小数にする
parseInt(text, radix) -> Number | 文字を整数にする

@Boolean
toString() -> String | "true" か "false"
valueOf() -> Boolean | true か false

@Object
constructor -> Function | 作ったときの関数（クラス）
hasOwnProperty(key) -> Boolean | key を自分で持っているか
isPrototypeOf(obj) -> Boolean | obj のもとになっているか
propertyIsEnumerable(key) -> Boolean | key が for…in で出てくるか
toLocaleString() -> String | 地域に合った文字にする
toString() -> String | 文字にする（ふつうは "[object Object]"）
valueOf() -> Any | 値そのもの

@Object.static
assign(target, ...sources) -> Object | sources の中身を target に写す
create(proto) -> Object | proto をもとにした新しいオブジェクト
defineProperty(obj, key, desc) -> Object | プロパティを細かく決めて作る
entries(obj) -> Array | [キー, 値] の組の配列
freeze(obj) -> Object | 変えられないようにする
fromEntries(pairs) -> Object | [キー, 値] の組からオブジェクトを作る
getOwnPropertyNames(obj) -> Array | すべてのキーの配列
getPrototypeOf(obj) -> Object | もとになっているもの
groupBy(items, fn) -> Object | fn の答えごとに分けたオブジェクト
hasOwn(obj, key) -> Boolean | obj が key を自分で持っているか
is(a, b) -> Boolean | a と b が同じ値か（NaN 同士も同じ）
isFrozen(obj) -> Boolean | 変えられないようにしてあるか
keys(obj) -> Array | キーの配列
seal(obj) -> Object | キーを増やしたり消したりできないようにする
setPrototypeOf(obj, proto) -> Object | もとを変える
values(obj) -> Array | 値の配列

@Function
apply(thisArg, args) -> Any | this と引数の配列を決めて呼ぶ
bind(thisArg, ...args) -> Function | this を決めた新しい関数
call(thisArg, ...args) -> Any | this を決めて呼ぶ
length -> Number | 引数の数
name -> String | 関数の名前
toString() -> String | 関数のコードの文字

@Map
clear() -> Void | 全部消す
delete(key) -> Boolean | key を消す
entries() -> Iterator | [キー, 値] の組を順に取り出すもの
forEach(fn) -> Void | (値, キー) を 1 つずつ fn に渡す
get(key) -> Any | key の値（なければ undefined）
has(key) -> Boolean | key があるか
keys() -> Iterator | キーを順に取り出すもの
set(key, value) -> Map | key に value を入れる
size -> Number | 入っている数
values() -> Iterator | 値を順に取り出すもの

@Map.static
groupBy(items, fn) -> Map | fn の答えごとに分けた Map

@Set
add(value) -> Set | value を入れる（同じものは 1 つだけ）
clear() -> Void | 全部消す
delete(value) -> Boolean | value を消す
difference(other) -> Set | other にないものだけの Set
entries() -> Iterator | [値, 値] の組を順に取り出すもの
forEach(fn) -> Void | 1 つずつ fn に渡す
has(value) -> Boolean | value が入っているか
intersection(other) -> Set | 両方にあるものの Set
isDisjointFrom(other) -> Boolean | 同じものが 1 つもないか
isSubsetOf(other) -> Boolean | 全部 other に入っているか
isSupersetOf(other) -> Boolean | other を全部ふくんでいるか
keys() -> Iterator | 値を順に取り出すもの
size -> Number | 入っている数
symmetricDifference(other) -> Set | どちらか片方にだけあるものの Set
union(other) -> Set | 両方を合わせた Set
values() -> Iterator | 値を順に取り出すもの

@Promise
catch(onRejected) -> Promise | 失敗したときにすること
finally(onFinally) -> Promise | 成功しても失敗しても最後にすること
then(onFulfilled, onRejected) -> Promise | 終わったら次にすること（結果を受け取る）

@Promise.static
all(promises) -> Promise | 全部が終わるのを待つ（1 つでも失敗したら失敗）
allSettled(promises) -> Promise | 全部が終わるのを待つ（成功・失敗の結果の一覧）
any(promises) -> Promise | どれか 1 つが成功するのを待つ
race(promises) -> Promise | いちばん早く終わったものを待つ
reject(reason) -> Promise | 失敗した Promise を作る
resolve(value) -> Promise | 成功した Promise を作る
withResolvers() -> Object | Promise と、それを終わらせる関数の組
try(fn) -> Promise | fn を動かして Promise にする

@Date
getDate() -> Number | 日（1〜31）
getDay() -> Number | 曜日（0 が日曜、6 が土曜）
getFullYear() -> Number | 年（4 けた）
getHours() -> Number | 時（0〜23）
getMilliseconds() -> Number | ミリ秒（0〜999）
getMinutes() -> Number | 分（0〜59）
getMonth() -> Number | 月（0 が 1 月、11 が 12 月。表示は +1 する）
getSeconds() -> Number | 秒（0〜59）
getTime() -> Number | 1970 年からのミリ秒
getTimezoneOffset() -> Number | 世界標準時との差（分）
setDate(day) -> Number | 日を変える
setFullYear(year) -> Number | 年を変える
setHours(hours) -> Number | 時を変える
setMinutes(minutes) -> Number | 分を変える
setMonth(month) -> Number | 月を変える（0 が 1 月）
setSeconds(seconds) -> Number | 秒を変える
setTime(ms) -> Number | 1970 年からのミリ秒で変える
toDateString() -> String | 日付の部分の文字
toISOString() -> String | "2025-01-31T09:00:00.000Z" の形の文字
toJSON() -> String | JSON にするときの文字
toLocaleDateString(locale) -> String | 日付の文字（"ja-JP" なら 2025/1/31）
toLocaleString(locale) -> String | 日付と時刻の文字
toLocaleTimeString(locale) -> String | 時刻の文字
toString() -> String | 日付と時刻の文字（英語）
toTimeString() -> String | 時刻の部分の文字
valueOf() -> Number | 1970 年からのミリ秒

@Date.static
now() -> Number | 今の時刻（1970 年からのミリ秒）。かかった時間を計るのに使う
parse(text) -> Number | 日付の文字をミリ秒にする
UTC(year, month, ...rest) -> Number | 世界標準時のミリ秒

@RegExp
exec(text) -> Array | 合った部分（グループつき。なければ null）
flags -> String | フラグ（"gi" など）
global -> Boolean | g が付いているか
lastIndex -> Number | 次に探し始める位置
source -> String | パターンの文字
test(text) -> Boolean | text が合うか

@Error
message -> String | エラーのメッセージ
name -> String | エラーの種類（TypeError など）
stack -> String | どこで起きたかの記録
cause -> Any | もとになったエラー

@Element
addEventListener(type, listener, options) -> Void | type（"click" など）が起きたら listener を動かす
after(...nodes) -> Void | すぐ後ろに入れる
animate(keyframes, options) -> Animation | 動き（アニメーション）をつける
append(...nodes) -> Void | 中の最後に入れる（文字も入れられる）
appendChild(node) -> Element | 中の最後に node を入れる
before(...nodes) -> Void | すぐ前に入れる
blur() -> Void | 入力の焦点（フォーカス）を外す
checked -> Boolean | チェックボックスにチェックが入っているか
children -> NodeList | 中にある要素の一覧
childNodes -> NodeList | 中にあるもの（文字もふくむ）の一覧
classList -> ClassList | class の一覧（add・remove・toggle で変える）
className -> String | class の文字
click() -> Void | クリックしたことにする
clientHeight -> Number | 見えている高さ
clientWidth -> Number | 見えている幅
cloneNode(deep) -> Element | コピーを作る（true で中身も）
closest(selector) -> Element | 自分か、外側で selector に合う最初の要素
contains(node) -> Boolean | node が中にあるか
dataset -> Object | data-〇〇 の値（data-id は dataset.id）
disabled -> Boolean | 使えなくしてあるか
files -> FileList | 選んだファイルの一覧（<input type="file">）
firstChild -> Element | 中の最初のもの
firstElementChild -> Element | 中の最初の要素
focus() -> Void | 入力の焦点（フォーカス）を合わせる
getAttribute(name) -> String | 属性の値
getBoundingClientRect() -> Object | 画面の中の位置と大きさ（x・y・width・height）
getContext(type) -> Context2D | canvas に描くための道具（"2d"）
hasAttribute(name) -> Boolean | 属性があるか
hidden -> Boolean | かくしてあるか
id -> String | id
innerHTML -> String | 中の HTML（入れるとタグとして読む）
innerText -> String | 中の文字（見えているもの）
insertAdjacentHTML(position, html) -> Void | 決めた場所に HTML を入れる（"beforeend" など）
lastChild -> Element | 中の最後のもの
lastElementChild -> Element | 中の最後の要素
matches(selector) -> Boolean | selector に合うか
name -> String | name 属性
nextElementSibling -> Element | すぐ後ろの要素
offsetHeight -> Number | 高さ（枠もふくむ）
offsetLeft -> Number | 左からの位置
offsetTop -> Number | 上からの位置
offsetWidth -> Number | 幅（枠もふくむ）
options -> NodeList | <select> の選択肢の一覧
outerHTML -> String | 自分をふくめた HTML
parentElement -> Element | 外側の要素
parentNode -> Element | 外側のもの
pause() -> Void | 止める（音・動画）
play() -> Promise | 鳴らす・再生する（音・動画）
placeholder -> String | 入力欄の薄い説明
prepend(...nodes) -> Void | 中の最初に入れる
previousElementSibling -> Element | すぐ前の要素
querySelector(selector) -> Element | 中で selector に合う最初の要素
querySelectorAll(selector) -> NodeList | 中で selector に合う要素すべて
remove() -> Void | ページから取り除く
removeAttribute(name) -> Void | 属性を消す
removeChild(node) -> Element | 中の node を取り除く
removeEventListener(type, listener) -> Void | addEventListener したものを外す
replaceChildren(...nodes) -> Void | 中身を全部入れかえる（何も渡さないと空にする）
replaceWith(...nodes) -> Void | 自分を入れかえる
requestFullscreen() -> Promise | 全画面にする
scrollIntoView(options) -> Void | 見える場所までスクロールする
scrollTop -> Number | 上からのスクロールの量
selectedIndex -> Number | <select> で選んでいる番号
setAttribute(name, value) -> Void | 属性を入れる
src -> String | 画像・音などのファイルの場所
style -> Style | 見た目（style.color = "red" など）
tagName -> String | タグの名前（"DIV" など大文字）
textContent -> String | 中の文字（入れても HTML にはならない）
toggleAttribute(name) -> Boolean | 属性があれば消し、なければ足す
type -> String | type 属性
value -> String | 入力された値（いつも文字。数にするなら Number(…)）
valueAsNumber -> Number | 入力された値を数で
width -> Number | 幅（canvas・img）
height -> Number | 高さ（canvas・img）
currentTime -> Number | 再生している位置（秒）
duration -> Number | 長さ（秒）
volume -> Number | 音の大きさ（0〜1）
loop -> Boolean | くり返して再生するか
muted -> Boolean | 音を消しているか
paused -> Boolean | 止まっているか
href -> String | リンク先
alt -> String | 画像の説明
onclick -> Function | クリックされたときの関数（addEventListener のほうが便利）
oninput -> Function | 入力されたときの関数
onchange -> Function | 変わったときの関数
onkeydown -> Function | キーを押したときの関数
onload -> Function | 読み込みが終わったときの関数
select() -> Void | 入力欄の文字を全部選ぶ
reset() -> Void | フォームを最初の状態にもどす
submit() -> Void | フォームを送る
checkValidity() -> Boolean | 入力が正しいか

@ClassList
add(...names) -> Void | class を足す
contains(name) -> Boolean | class が付いているか
length -> Number | class の数
remove(...names) -> Void | class を消す
replace(oldName, newName) -> Boolean | class を入れかえる
toggle(name, force) -> Boolean | あれば消し、なければ足す

@Style
backgroundColor -> String | 背景の色
color -> String | 文字の色
display -> String | 見せ方（"none" でかくす）
fontSize -> String | 文字の大きさ（"20px" など）
height -> String | 高さ
left -> String | 左からの位置
opacity -> String | 不透明度（0〜1）
position -> String | 位置の決め方（"absolute" など）
top -> String | 上からの位置
transform -> String | 回転・移動・拡大など
visibility -> String | 見えるか（"hidden" でかくす）
width -> String | 幅
setProperty(name, value) -> Void | CSS の値を入れる（"--color" なども）
cssText -> String | style の全部の文字

@Event
altKey -> Boolean | Alt キーを押していたか
button -> Number | 押したマウスのボタン（0 が左）
clientX -> Number | マウスの横の位置（画面の中）
clientY -> Number | マウスの縦の位置（画面の中）
code -> String | 押したキーの場所の名前（"KeyA" など）
ctrlKey -> Boolean | Ctrl キーを押していたか
currentTarget -> Element | listener を付けた要素
deltaY -> Number | ホイールを回した量（縦）
detail -> Any | CustomEvent で渡したもの
key -> String | 押したキー（"a"・"Enter"・"ArrowUp" など）
metaKey -> Boolean | Command（Windows キー）を押していたか
offsetX -> Number | 要素の中でのマウスの横の位置
offsetY -> Number | 要素の中でのマウスの縦の位置
pageX -> Number | ページの中でのマウスの横の位置
pageY -> Number | ページの中でのマウスの縦の位置
preventDefault() -> Void | ブラウザがふだんすること（送信・リンクの移動など）を止める
repeat -> Boolean | キーを押しっぱなしにしているか
shiftKey -> Boolean | Shift キーを押していたか
stopPropagation() -> Void | 外側の要素に伝わらないようにする
target -> Element | 起きた要素（クリックされた要素など）
touches -> NodeList | さわっている指の一覧
type -> String | 何が起きたか（"click" など）
timeStamp -> Number | 起きた時刻

@Response
arrayBuffer() -> Promise | 中身をバイトで
blob() -> Promise | 中身をファイルのような形で
headers -> Headers | 返ってきたヘッダー
json() -> Promise | 中身を JSON として読む（await res.json()）
ok -> Boolean | うまくいったか（200〜299）
status -> Number | 結果の番号（200・404 など）
statusText -> String | 結果の説明
text() -> Promise | 中身を文字として読む
url -> String | 取りに行った場所

@Context2D
arc(x, y, radius, startAngle, endAngle) -> Void | 円（の一部）の線を作る（角度はラジアン。円なら 0 〜 Math.PI * 2）
beginPath() -> Void | 新しい線を描き始める
bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) -> Void | ベジェ曲線を作る
clearRect(x, y, width, height) -> Void | 四角の部分を消す（全部消すなら 0, 0, canvas.width, canvas.height）
closePath() -> Void | 線を始めの点に戻して閉じる
createLinearGradient(x0, y0, x1, y1) -> Object | 直線のグラデーション
drawImage(image, x, y, width, height) -> Void | 画像を描く
ellipse(x, y, rx, ry, rotation, start, end) -> Void | だ円の線を作る
fill() -> Void | 作った形をぬる
fillRect(x, y, width, height) -> Void | ぬった四角を描く
fillStyle -> String | ぬる色（"red"・"#ff0000" など）
fillText(text, x, y) -> Void | 文字を描く
font -> String | 文字の大きさと書体（"24px sans-serif"）
getImageData(x, y, width, height) -> Object | 点（ピクセル）の色を読む
globalAlpha -> Number | 不透明度（0〜1）
lineTo(x, y) -> Void | 今の点から (x, y) まで線を作る
lineWidth -> Number | 線の太さ
measureText(text) -> Object | 文字の幅を計る（.width）
moveTo(x, y) -> Void | 線の始まりの点を動かす
putImageData(data, x, y) -> Void | 点（ピクセル）の色を書く
rect(x, y, width, height) -> Void | 四角の線を作る
restore() -> Void | save した設定にもどす
rotate(angle) -> Void | 回す（ラジアン）
roundRect(x, y, width, height, radius) -> Void | 角の丸い四角の線を作る
save() -> Void | 今の設定を覚えておく
scale(x, y) -> Void | 大きさを変える
setLineDash(segments) -> Void | 点線にする
stroke() -> Void | 作った線を描く
strokeRect(x, y, width, height) -> Void | 四角の線を描く
strokeStyle -> String | 線の色
strokeText(text, x, y) -> Void | 文字のふちを描く
textAlign -> String | 文字の横のそろえ方（"center" など）
textBaseline -> String | 文字の縦のそろえ方（"middle" など）
translate(x, y) -> Void | 描く場所をずらす
canvas -> Element | この道具の canvas

@NodeList
forEach(fn) -> Void | 1 つずつ fn に渡す
item(index) -> Element | index 番目の要素
length -> Number | 数
entries() -> Iterator | [番号, 要素] の組
keys() -> Iterator | 番号
values() -> Iterator | 要素

@Storage
clear() -> Void | 保存したものを全部消す
getItem(key) -> String | 保存した key の値（文字。なければ null）
key(index) -> String | index 番目のキー
length -> Number | 保存している数
removeItem(key) -> Void | key を消す
setItem(key, value) -> Void | key で value を保存する（文字になる。オブジェクトは JSON.stringify で）

@URL
hash -> String | # から後ろ
host -> String | ホスト名とポート
hostname -> String | ホスト名
href -> String | URL 全部
origin -> String | プロトコルとホスト
pathname -> String | パス（/ から）
protocol -> String | "https:" など
search -> String | ? から後ろ
searchParams -> URLSearchParams | ? の後ろの値を読む道具
toString() -> String | URL の文字

@URLSearchParams
append(name, value) -> Void | 値を足す
delete(name) -> Void | 消す
get(name) -> String | name の値
getAll(name) -> Array | name の値すべて
has(name) -> Boolean | name があるか
set(name, value) -> Void | 値を入れる
toString() -> String | "a=1&b=2" の形の文字

@FormData
append(name, value) -> Void | 値を足す
get(name) -> Any | name の値
getAll(name) -> Array | name の値すべて
has(name) -> Boolean | name があるか
set(name, value) -> Void | 値を入れる
delete(name) -> Void | 消す

@Interface
close() -> Void | 入力の受け付けを終わる（終わらないとプログラムが止まらない）
on(event, fn) -> Interface | "line"（1 行入力されたら）などで fn を動かす
prompt() -> Void | 入力を待つ
question(query, fn) -> Void | query と聞いて、答えを fn に渡す
setPrompt(text) -> Void | 入力の前に出す文字を決める

@console
assert(condition, ...data) -> Void | condition が false のときだけエラーを出す
clear() -> Void | 表示を消す
count(label) -> Void | 呼ばれた回数を数えて出す
countReset(label) -> Void | 数えた回数をもどす
debug(...data) -> Void | デバッグ用に表示する
dir(obj) -> Void | オブジェクトの中身をくわしく表示する
error(...data) -> Void | エラーとして（赤く）表示する
group(...label) -> Void | ここから字下げしてまとめる
groupCollapsed(...label) -> Void | 閉じた形でまとめる
groupEnd() -> Void | まとめを終わる
info(...data) -> Void | お知らせとして表示する
log(...data) -> Void | 表示する（いちばんよく使う）
table(data) -> Void | 配列・オブジェクトを表で表示する
time(label) -> Void | 時間を計り始める
timeEnd(label) -> Void | 計った時間を出して終わる
timeLog(label) -> Void | 途中の時間を出す
trace(...data) -> Void | どこから呼ばれたかを出す
warn(...data) -> Void | 注意として（黄色く）表示する

@Math
abs(x) -> Number | 絶対値（- を取った値）
acos(x) -> Number | 逆余弦（ラジアン）
asin(x) -> Number | 逆正弦（ラジアン）
atan(x) -> Number | 逆正接（ラジアン）
atan2(y, x) -> Number | 点 (x, y) の向きの角度（ラジアン）。順番は y が先
cbrt(x) -> Number | 立方根
ceil(x) -> Number | 小数を切り上げた整数（1.2 → 2）
cos(x) -> Number | 余弦（コサイン。x はラジアン）
E -> Number | 自然対数の底 e（2.718…）
exp(x) -> Number | e の x 乗
floor(x) -> Number | 小数を切り捨てた整数（1.8 → 1）
hypot(...values) -> Number | 原点からの距離（√(x² + y²)）
LN10 -> Number | log(10)
LN2 -> Number | log(2)
log(x) -> Number | 自然対数
log10(x) -> Number | 常用対数（10 を底とする）
log2(x) -> Number | 2 を底とする対数
max(...values) -> Number | いちばん大きい値（配列なら Math.max(...arr)）
min(...values) -> Number | いちばん小さい値（配列なら Math.min(...arr)）
PI -> Number | 円周率（3.14159…）
pow(x, y) -> Number | x の y 乗（x ** y と同じ）
random() -> Number | 0 以上 1 未満のランダムな数。1〜6 なら Math.floor(Math.random() * 6) + 1
round(x) -> Number | 四捨五入した整数（2.5 → 3）
sign(x) -> Number | 正なら 1・負なら -1・0 なら 0
sin(x) -> Number | 正弦（サイン。x はラジアン）
sqrt(x) -> Number | 平方根（ルート）
SQRT2 -> Number | √2
tan(x) -> Number | 正接（タンジェント。x はラジアン）
trunc(x) -> Number | 小数の部分を捨てた整数（-1.8 → -1）
clz32(x) -> Number | 32 ビットで、前に並ぶ 0 の数
fround(x) -> Number | 32 ビットの小数にした値
imul(a, b) -> Number | 32 ビットの整数のかけ算
log1p(x) -> Number | log(1 + x)
expm1(x) -> Number | e の x 乗 - 1
sinh(x) -> Number | 双曲線正弦
cosh(x) -> Number | 双曲線余弦
tanh(x) -> Number | 双曲線正接
asinh(x) -> Number | 逆双曲線正弦
acosh(x) -> Number | 逆双曲線余弦
atanh(x) -> Number | 逆双曲線正接
LOG10E -> Number | 1 / log(10)
LOG2E -> Number | 1 / log(2)
SQRT1_2 -> Number | √(1/2)

@JSON
parse(text, reviver) -> Any | JSON の文字を読んで、オブジェクト・配列にする
stringify(value, replacer, space) -> String | オブジェクト・配列を JSON の文字にする（space に 2 で見やすく）

@document
activeElement -> Element | 入力の焦点（フォーカス）がある要素
addEventListener(type, listener) -> Void | ページ全体で type が起きたら listener を動かす（"keydown" など）
body -> Element | <body> の要素
cookie -> String | クッキー
createElement(tagName) -> Element | 新しい要素を作る（ページに出すには append する）
createTextNode(text) -> Element | 文字だけのものを作る
documentElement -> Element | <html> の要素
getElementById(id) -> Element | id の要素（# は付けない。なければ null）
getElementsByClassName(name) -> NodeList | class の要素すべて
getElementsByTagName(name) -> NodeList | タグの要素すべて
getElementsByName(name) -> NodeList | name 属性の要素すべて
head -> Element | <head> の要素
hidden -> Boolean | ページが見えていないか
querySelector(selector) -> Element | selector（"#id"・".class"・"p" など）に合う最初の要素
querySelectorAll(selector) -> NodeList | selector に合う要素すべて
readyState -> String | 読み込みの状態（"complete" なら終わり）
removeEventListener(type, listener) -> Void | addEventListener したものを外す
title -> String | ページの題名（タブの文字）
URL -> String | ページの URL
visibilityState -> String | 見えているか（"visible"・"hidden"）
write(text) -> Void | ページに書く（あとから使うとページが消えるので、ふつうは使わない）
createDocumentFragment() -> Element | まとめて入れるための入れもの
elementFromPoint(x, y) -> Element | 画面の (x, y) にある要素
exitFullscreen() -> Promise | 全画面をやめる
fonts -> Object | 読み込んだフォント
forms -> NodeList | フォームの一覧
images -> NodeList | 画像の一覧
links -> NodeList | リンクの一覧
location -> Location | ページの場所
referrer -> String | 前のページの URL
getSelection() -> Object | 選んでいる文字
hasFocus() -> Boolean | ページに焦点があるか
startViewTransition(fn) -> Object | 画面の切りかえを動きつきにする

@window
addEventListener(type, listener) -> Void | ウィンドウで type が起きたら listener を動かす（"resize"・"load" など）
alert(message) -> Void | お知らせを出す
cancelAnimationFrame(id) -> Void | requestAnimationFrame を取り消す
clearInterval(id) -> Void | setInterval を止める
clearTimeout(id) -> Void | setTimeout を取り消す
confirm(message) -> Boolean | OK・キャンセルを聞く（OK なら true）
devicePixelRatio -> Number | 画面のきめ細かさ
document -> Document | ページ
getComputedStyle(element) -> Style | 本当に使われている見た目
history -> History | 前後のページ
innerHeight -> Number | 見えている高さ
innerWidth -> Number | 見えている幅
localStorage -> Storage | ブラウザに保存する場所（閉じても残る）
location -> Location | ページの場所
matchMedia(query) -> Object | 画面の大きさなどの条件に合うか
navigator -> Navigator | ブラウザの情報
open(url) -> Object | 新しいウィンドウ（タブ）を開く
prompt(message, default) -> String | 入力してもらう（答えは文字。キャンセルなら null）
requestAnimationFrame(fn) -> Number | 次に画面を描くときに fn を動かす（アニメーション用）
scrollTo(x, y) -> Void | スクロールする
scrollY -> Number | 縦にスクロールした量
sessionStorage -> Storage | ブラウザに保存する場所（閉じると消える）
setInterval(fn, ms) -> Number | ms ミリ秒ごとに fn をくり返す
setTimeout(fn, ms) -> Number | ms ミリ秒後に fn を 1 回動かす
print() -> Void | 印刷する

@location
hash -> String | # から後ろ
host -> String | ホスト
hostname -> String | ホスト名
href -> String | URL 全部（入れるとそのページへ移る）
origin -> String | プロトコルとホスト
pathname -> String | パス
protocol -> String | "https:" など
reload() -> Void | ページを読み直す
replace(url) -> Void | 履歴を残さずに移る
assign(url) -> Void | ページを移る
search -> String | ? から後ろ

@navigator
clipboard -> Object | クリップボード（await navigator.clipboard.writeText(文字) でコピー）
geolocation -> Object | 今いる場所を調べる道具
language -> String | ブラウザの言語（"ja" など）
languages -> Array | 言語の一覧
onLine -> Boolean | ネットにつながっているか
userAgent -> String | ブラウザの種類の文字
vibrate(pattern) -> Boolean | ふるえさせる（スマホ）
share(data) -> Promise | 共有する（スマホ）
mediaDevices -> Object | カメラ・マイクの道具
getGamepads() -> Array | ゲームパッドの一覧
hardwareConcurrency -> Number | CPU の数
maxTouchPoints -> Number | 同時にさわれる指の数
serviceWorker -> Object | Service Worker の道具

@history
back() -> Void | 前のページにもどる
forward() -> Void | 次のページに進む
go(delta) -> Void | delta ページ動く
length -> Number | 履歴の数
pushState(state, title, url) -> Void | 履歴を足す（ページは読み直さない）
replaceState(state, title, url) -> Void | 今の履歴を入れかえる
state -> Any | 今の履歴の state

@performance
now() -> Number | ページを開いてからのミリ秒（小数まで。時間を計るのに使う）
mark(name) -> Object | 時刻に名前を付けて覚える
measure(name, start, end) -> Object | 2 つの印の間の時間

@crypto
getRandomValues(array) -> Array | 安全なランダムな数で埋める
randomUUID() -> String | ランダムな ID（"36b8f84d-…"）
subtle -> Object | 暗号の道具

@process
argv -> Array | コマンドで渡したもの（[0] は node、[1] はファイル、[2] から自分で渡したもの）
arch -> String | CPU の種類
chdir(dir) -> Void | 今いるフォルダを変える
cwd() -> String | 今いるフォルダ
env -> Object | 環境変数（process.env.PATH など）
exit(code) -> Void | プログラムを終わる（0 はうまくいった）
exitCode -> Number | 終わるときの番号
hrtime -> Function | 細かい時間を計る
memoryUsage() -> Object | 使っているメモリ
nextTick(fn) -> Void | 今の処理のすぐ後に fn を動かす
on(event, fn) -> Object | "exit" などが起きたら fn を動かす
pid -> Number | プロセスの番号
platform -> String | OS（"win32"・"darwin"・"linux"）
stderr -> Stream | エラーの出力先
stdin -> Stream | 入力（キーボード）
stdout -> Stream | 出力先（process.stdout.write(文字) で改行なしで出す）
uptime() -> Number | 動いている秒数
version -> String | Node.js の版
versions -> Object | 版の一覧

@Stream
on(event, fn) -> Stream | "data"・"end" などが起きたら fn を動かす
pipe(dest) -> Stream | 別の流れにつなぐ
setEncoding(encoding) -> Stream | 文字コードを決める（"utf8"）
write(chunk) -> Boolean | 書き出す（改行は付かない）
end() -> Void | 終わる
resume() -> Stream | 読み始める
pause() -> Stream | 読むのを止める
isTTY -> Boolean | ターミナルにつながっているか

@fs
appendFileSync(path, data) -> Void | ファイルの最後に書き足す
copyFileSync(src, dest) -> Void | ファイルをコピーする
createReadStream(path) -> Stream | 少しずつ読む
createWriteStream(path) -> Stream | 少しずつ書く
existsSync(path) -> Boolean | ファイル・フォルダがあるか
mkdirSync(path, options) -> Void | フォルダを作る（{ recursive: true } で途中も）
promises -> Object | await で使える版（fs.promises.readFile など）
readdirSync(path) -> Array | フォルダの中の名前の一覧
readFile(path, encoding, callback) -> Void | ファイルを読む（終わったら callback）
readFileSync(path, encoding) -> String | ファイルを読む（"utf8" を渡すと文字で）
renameSync(oldPath, newPath) -> Void | 名前を変える・移す
rmSync(path, options) -> Void | 消す（{ recursive: true } でフォルダごと）
statSync(path) -> Object | 大きさ・日時などの情報
unlinkSync(path) -> Void | ファイルを消す
watch(path, listener) -> Object | 変わったら知らせる
writeFile(path, data, callback) -> Void | ファイルに書く（終わったら callback）
writeFileSync(path, data) -> Void | ファイルに書く（前の中身は消える）

@path
basename(path, ext) -> String | ファイル名の部分
delimiter -> String | PATH の区切り（";" か ":"）
dirname(path) -> String | フォルダの部分
extname(path) -> String | 拡張子（".js" など）
format(obj) -> String | 部品から場所の文字を作る
isAbsolute(path) -> Boolean | フルパスか
join(...paths) -> String | 場所をつなぐ（区切りは自動）
normalize(path) -> String | 場所の書き方を整える
parse(path) -> Object | 場所を部品に分ける
relative(from, to) -> String | from から to への場所
resolve(...paths) -> String | フルパスにする
sep -> String | 区切りの文字（"\\" か "/"）

@readline
createInterface(options) -> Interface | 1 行ずつ入力を読む道具（{ input: process.stdin, output: process.stdout }）
emitKeypressEvents(stream) -> Void | キーを押したことを知らせるようにする

@os
cpus() -> Array | CPU の一覧
EOL -> String | 改行の文字
freemem() -> Number | 空いているメモリ
homedir() -> String | ユーザーのフォルダ
hostname() -> String | コンピューターの名前
platform() -> String | OS の名前
tmpdir() -> String | 一時的なファイルの場所
totalmem() -> Number | メモリの大きさ
type() -> String | OS の種類
uptime() -> Number | 動いている秒数
userInfo() -> Object | ユーザーの情報

@http
createServer(handler) -> Object | Web サーバーを作る（.listen(3000) で始める）
get(url, callback) -> Object | Web から取ってくる
request(url, options, callback) -> Object | Web に送る

@Global
alert(message) -> Void | お知らせを出す（ブラウザ）
atob(text) -> String | Base64 を元にもどす
btoa(text) -> String | Base64 にする
cancelAnimationFrame(id) -> Void | requestAnimationFrame を取り消す
clearInterval(id) -> Void | setInterval を止める
clearTimeout(id) -> Void | setTimeout を取り消す
confirm(message) -> Boolean | OK・キャンセルを聞く（ブラウザ。OK なら true）
decodeURIComponent(text) -> String | URL 用の文字を元にもどす
encodeURIComponent(text) -> String | URL に使える文字にする
fetch(url, options) -> Promise | ネットから取ってくる（await fetch(url) → await res.json()）
getComputedStyle(element) -> Style | 本当に使われている見た目
isFinite(value) -> Boolean | ふつうの数か
isNaN(value) -> Boolean | 数にできないか
parseFloat(text) -> Number | 文字を小数にする（"3.5kg" → 3.5）
parseInt(text, radix) -> Number | 文字を整数にする（"42px" → 42）
prompt(message, default) -> String | 入力してもらう（ブラウザ。答えは文字・キャンセルなら null）
queueMicrotask(fn) -> Void | 今の処理のすぐ後に fn を動かす
require(id) -> Any | モジュールを読み込む（Node.js）
requestAnimationFrame(fn) -> Number | 次に画面を描くときに fn を動かす（ブラウザ）
setInterval(fn, ms) -> Number | ms ミリ秒ごとに fn をくり返す（止めるときは clearInterval）
setTimeout(fn, ms) -> Number | ms ミリ秒後に fn を 1 回動かす
structuredClone(value) -> Any | 中身まで丸ごとコピーする
Number(value) -> Number | 数にする（"12" → 12。数にできなければ NaN）
String(value) -> String | 文字にする
Boolean(value) -> Boolean | true か false にする
Array(length) -> Array | 配列を作る
Object(value) -> Object | オブジェクトにする
`;

export interface ApiMember {
  name: string;
  /** メソッドなら引数の文字（"x, y"）。プロパティなら null */
  params: string | null;
  /** 戻り値・プロパティの型 */
  ret: string | null;
  doc: string;
}

function parse(text: string): Map<string, Map<string, ApiMember>> {
  const out = new Map<string, Map<string, ApiMember>>();
  let cur: Map<string, ApiMember> | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("@")) {
      cur = new Map();
      out.set(line.slice(1), cur);
      continue;
    }
    if (!cur) continue;
    const m = /^([\w$]+)(?:\(([^)]*)\))?\s*(?:->\s*([\w.]+))?\s*\|\s*(.+)$/.exec(line);
    if (!m) continue;
    cur.set(m[1], { name: m[1], params: m[2] !== undefined ? m[2] : null, ret: m[3] ?? null, doc: m[4] });
  }
  return out;
}

/** 型の名前 → メンバー */
export const JS_API = parse(DATA);

/** 型から呼ぶもの（Math・console・document など）。名前 → 表の名前 */
export const STATIC_OBJECTS: Record<string, string> = {
  console: "console",
  Math: "Math",
  JSON: "JSON",
  Object: "Object.static",
  Array: "Array.static",
  Number: "Number.static",
  String: "String.static",
  Promise: "Promise.static",
  Date: "Date.static",
  Map: "Map.static",
  document: "document",
  window: "window",
  location: "location",
  navigator: "navigator",
  history: "history",
  performance: "performance",
  crypto: "crypto",
  localStorage: "Storage",
  sessionStorage: "Storage",
  process: "process",
};

/** メンバーをすべて知っている型（ない名前を使ったら、まちがいとして知らせてよいもの） */
export const COMPLETE_TYPES = new Set(["console", "Math", "JSON", "Object.static", "Array.static", "Number.static", "String.static", "Promise.static", "Date.static"]);

/** Node.js のモジュール → 表の名前 */
export const NODE_MODULES: Record<string, string> = { fs: "fs", "node:fs": "fs", path: "path", "node:path": "path", readline: "readline", "node:readline": "readline", os: "os", "node:os": "os", http: "http", "node:http": "http" };

/** どの型でも出てくる、よく使うメンバーの名前（つづりのまちがいを見つけるため） */
export const KNOWN_MEMBERS: Set<string> = (() => {
  const s = new Set<string>();
  for (const [type, members] of JS_API) {
    if (type === "Global") continue;
    for (const k of members.keys()) s.add(k);
  }
  // 表にはないが、よく使うもの
  for (const k of ["prototype", "constructor", "then", "length", "name", "value", "data", "id", "key", "keyCode", "which", "x", "y", "w", "h", "dx", "dy"]) s.add(k);
  return s;
})();

/** その型のメンバー（なければ null） */
export function membersOf(type: string): Map<string, ApiMember> | null {
  return JS_API.get(type) ?? null;
}

/** 関数のように書いたときの見出し（push(...items) → 戻り値） */
export function signature(m: ApiMember): string {
  return m.params !== null ? `${m.name}(${m.params})` : m.name;
}
