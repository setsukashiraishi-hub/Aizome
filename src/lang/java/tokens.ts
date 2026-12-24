// Java の文法で使う、自分で読むトークン
import { ExternalTokenizer } from "@lezer/lr";
import { closeAngle } from "./parser.terms";

/**
 * 型の閉じかっこ「>」。Map<String, List<Integer>> の「>>」を、ずらし算の「>>」ではなく
 * 閉じかっこ 2 つとして読むために、閉じかっこが来られるところでは 1 文字ずつ読む。
 * （読み方の候補がいくつもあるとき、それぞれで調べ直すように contextual にする）
 */
export const angles = new ExternalTokenizer(
  (input, stack) => {
    if (input.next == 62 /* > */ && stack.canShift(closeAngle)) input.acceptToken(closeAngle, 1);
  },
  { contextual: true },
);
