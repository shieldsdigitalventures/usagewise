// Text from files, commands and models must not be able to drive the terminal it is printed in.
import { stripAnsi } from './reduce.mjs'

export const terminalSafe = (text) => stripAnsi(text).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
export const terminalSafeLine = (text) => terminalSafe(text.replaceAll(/[\r\n]+/g, ' '))
