// node|bun hold.ts DIR: has the folder, starts a program that lives on, says its number, and stays until it is killed. For files.mjs.
import { spawn } from 'node:child_process'
import { folder } from '../../../server/guest/hosts/folder.ts'

folder(process.argv[2]!)
const other = spawn('sleep', ['60'], { stdio: 'ignore', detached: true })
other.unref()
console.log('has it ' + other.pid)
setInterval(() => {}, 1000)
