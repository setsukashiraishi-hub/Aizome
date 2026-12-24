// C・C++ の文法で使う、自分で読むトークン。@lezer/cpp 1.1.6 の tokens.js を TypeScript にしたもの
// （MIT License, Copyright (C) 2018 by Marijn Haverbeke and others）。
// 型の上で input.next が変わらないように見えるところは input.peek(0)（同じ値）で読む
import {ExternalTokenizer} from "@lezer/lr"
import {RawString, templateArgsEndFallback, MacroName} from "./parser.terms"

const R = 82, L = 76, u = 117, U = 85,
      a = 97, z = 122, A = 65, Z = 90, Underscore = 95,
      Zero = 48,
      Quote = 34,
      ParenL = 40, ParenR = 41,
      Space = 32,
      GreaterThan = 62

export const rawString = new ExternalTokenizer(input => {
  // Raw string literals can start with: R, LR, uR, UR, u8R
  if (input.peek(0) == L || input.peek(0) == U) {
    input.advance()
  } else if (input.peek(0) == u) {
    input.advance()
    if (input.peek(0) == Zero + 8) input.advance()
  }
  if (input.peek(0) != R) return
  input.advance()
  if (input.peek(0) != Quote) return
  input.advance()

  let marker = ""
  while (input.peek(0) != ParenL) {
    if (input.peek(0) == Space || input.peek(0) <= 13 || input.peek(0) == ParenR) return
    marker += String.fromCharCode(input.peek(0))
    input.advance()
  }
  input.advance()

  for (;;) {
    if (input.peek(0) < 0)
      return input.acceptToken(RawString)
    if (input.peek(0) == ParenR) {
      let match = true
      for (let i = 0; match && i < marker.length; i++)
        if (input.peek(i + 1) != marker.charCodeAt(i)) match = false
      if (match && input.peek(marker.length + 1) == Quote)
        return input.acceptToken(RawString, 2 + marker.length)
    }
    input.advance()
  }
})

export const fallback = new ExternalTokenizer(input => {
  if (input.next == GreaterThan) {
    // Provide a template-args-closing token when the next characters
    // are ">>", in which case the regular tokenizer will only see a
    // bit shift op.
    if (input.peek(1) == GreaterThan)
      input.acceptToken(templateArgsEndFallback, 1)
  } else {
    // Notice all-uppercase identifiers
    let sawLetter = false, i = 0
    for (;; i++) {
      if (input.next >= A && input.next <= Z) sawLetter = true
      else if (input.next >= a && input.next <= z) return
      else if (input.next != Underscore && !(input.next >= Zero && input.next <= Zero + 9)) break
      input.advance()
    }
    if (sawLetter && i > 1) input.acceptToken(MacroName)
  }
}, {extend: true})
