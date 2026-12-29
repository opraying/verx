"""Tests of Blood as functions of a program, for machines that `blood test` does not run on."""
import re


def end_of(code, at):
    """Where the expression that begins at `at` ends."""
    depth = 0
    quoted = False
    while at < len(code):
        c = code[at]
        if quoted:
            if c == '\\':
                at += 1
            elif c == '"':
                quoted = False
        elif c == '"':
            quoted = True
        elif c in '([{':
            depth += 1
        elif c in ')]}':
            if depth == 0:
                return at
            depth -= 1
        elif depth == 0 and (c == ';' or c == '\n' and not re.match(r'\s*(&&|\|\||[=!]=|\.)', code[at:])):
            return at
        at += 1
    return at


def held(code, call):
    """An `assert` would be a way out of a function, on which everything had to be released, so it only reports: as a call
    of `call` with its line and what it says."""
    out = []
    at = 0
    for m in re.finditer(r'(?m)(?:^\s*|[{;] ?|=> )(assert )', code):
        if m.start(1) < at:
            continue
        end = end_of(code, m.end(1))
        line = code.count('\n', 0, m.start(1)) + 1
        out.append(code[at:m.start(1)] + f'{call}({line}, ({code[m.end(1):end].rstrip()}))' + (' ' if code[end:end + 1] == '}' else ''))
        at = end
    return ''.join(out) + code[at:]


def as_functions(code, call, head):
    """The file's tests as functions, each with the head that `head` gives for its name and its body."""
    code = held(code, call)

    def begin(m):
        return head(m[1], re.split(r'(?m)^\}', code[m.end():], maxsplit=1)[0])
    return re.sub(r'(?m)^test "((?:[^"\\]|\\.)*)" \{', begin, code).replace(', std.test.Asserts', '')
