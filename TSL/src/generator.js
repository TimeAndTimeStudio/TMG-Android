/*
    TSL (Time and Time Studio Language)
    Copyright (C) 2026 Time And Time Studio

*/

'use strict';

const { GeneratorError, getSourceLine } = require('./errors');

function createGenerator(source, filename = '<anonymous>') {
  let indentLevel = 0;
  let scopeStack = [];
  let inFunction = false;
  let publicFunctions = [];

  function reset() {
    indentLevel = 0;
    scopeStack = [new Set()];
    inFunction = false;
    publicFunctions = [];
  }

  function pushScope() {
    scopeStack.push(new Set());
    indentLevel++;
  }

  function popScope() {
    scopeStack.pop();
    indentLevel--;
  }

  function declareVar(name) {
    scopeStack[scopeStack.length - 1].add(name);
  }

  function isDeclared(name) {
    for (let i = scopeStack.length - 1; i >= 0; i--) {
      if (scopeStack[i].has(name)) {
        return true;
      }
    }
    return false;
  }

  function indent() {
    return '  '.repeat(indentLevel);
  }

  function generateNode(node) {
    if (!node || !node.type) {
      return '';
    }

    const generator = {
      Program: generateProgram,
      NumberLiteral: generateNumberLiteral,
      StringLiteral: generateStringLiteral,
      BooleanLiteral: generateBooleanLiteral,
      NullLiteral: generateNullLiteral,
      Identifier: generateIdentifier,
      BinaryExpression: generateBinaryExpression,
      UnaryExpression: generateUnaryExpression,
      ParenthesizedExpression: generateParenthesizedExpression,
      CallExpression: generateCallExpression,
      ArrayExpression: generateArrayExpression,
      ObjectExpression: generateObjectExpression,
      Property: generateProperty,
      MemberExpression: generateMemberExpression,
      ArrayAccess: generateArrayAccess,
      Assignment: generateAssignment,
      SetStatement: generateSetStatement,
      IfStatement: generateIfStatement,
      WhileStatement: generateWhileStatement,
      ForStatement: generateForStatement,
      FunctionDeclaration: generateFunctionDeclaration,
      ReturnStatement: generateReturnStatement,
      BreakStatement: generateBreakStatement,
      ContinueStatement: generateContinueStatement,
      Pass: generatePass,
      ExpressionStatement: generateExpressionStatement,
    };

    const gen = generator[node.type];
    if (!gen) {
      const loc = node.location || {};
      const sourceLine = getSourceLine(source, loc.line);
      throw new GeneratorError(
        `Unknown node type: ${node.type}`,
        filename,
        loc.line,
        loc.column,
        sourceLine
      );
    }

    return gen(node);
  }

  function generateProgram(node) {
    reset();
    const lines = ["'use strict';"];
    for (const stmt of node.body) {
      const code = generateStatement(stmt);
      if (code) lines.push(code);
    }
    for (const funcName of publicFunctions) {
      lines.push(`window.${funcName} = ${funcName};`);
    }
    return lines.join('\n') + '\n';
  }

  function generateStatement(stmt) {
    if (!stmt || !stmt.type) return '';
    if (stmt.type === 'ExpressionStatement') {
      return generateExpressionStatement(stmt);
    }
    const code = generateNode(stmt);
    return code;
  }

  // === Literals ===

  function generateNumberLiteral(node) {
    return String(node.value);
  }

  function generateStringLiteral(node) {
    return JSON.stringify(node.value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }

  function generateBooleanLiteral(node) {
    return node.value ? 'true' : 'false';
  }

  function generateNullLiteral() {
    return 'null';
  }

  // === Identifier ===

  function generateIdentifier(node) {
    return node.name;
  }

  // === Member Expression ===

  function generateMemberExpression(node) {
    const obj = generateNode(node.object);
    const prop = generateNode(node.property);
    return `${obj}.${prop}`;
  }

  // === Array Access ===

  function generateArrayAccess(node) {
    const obj = generateNode(node.object);
    const idx = generateNode(node.index);
    return `${obj}[${idx}]`;
  }

  // === Binary Expression ===

  function generateBinaryExpression(node) {
    const left = generateNode(node.left);
    const right = generateNode(node.right);
    let op = node.operator;
    if (op === 'and') op = '&&';
    if (op === 'or') op = '||';
    return `${left} ${op} ${right}`;
  }

  // === Unary Expression ===

  function generateUnaryExpression(node) {
    const arg = generateNode(node.argument);
    let op = node.operator;
    if (op === 'not') return `!${arg}`;
    return `${op} ${arg}`;
  }

  // === Parenthesized Expression ===

  function generateParenthesizedExpression(node) {
    const expr = generateNode(node.expression);
    return `(${expr})`;
  }

  // === Call Expression ===

  function generateCallExpression(node) {
    let callee = generateNode(node.callee);
    if (callee === 'print') {
      callee = 'console.log';
    }
    if (callee.endsWith('.append')) {
      callee = callee.replace('.append', '.push');
    }
    
    // Math functions
    const mathFunctions = {
      'abs': 'Math.abs',
      'sqrt': 'Math.sqrt',
      'pow': 'Math.pow',
      'floor': 'Math.floor',
      'ceil': 'Math.ceil',
      'round': 'Math.round',
      'min': 'Math.min',
      'max': 'Math.max',
      'sin': 'Math.sin',
      'cos': 'Math.cos',
      'tan': 'Math.tan',
      'log': 'Math.log',
      'exp': 'Math.exp',
      'random': 'Math.random',
      'PI': 'Math.PI'
    };
    
    if (mathFunctions[callee]) {
      callee = mathFunctions[callee];
    }
    
    const args = node.arguments.map(arg => generateNode(arg)).join(', ');
    return `${callee}(${args})`;
  }

  // === Array Expression ===

  function generateArrayExpression(node) {
    const elements = node.elements.map(el => generateNode(el));
    return `[${elements.join(', ')}]`;
  }

  // === Object Expression ===

  function generateObjectExpression(node) {
    const props = node.properties.map(prop => generateNode(prop));
    return `{ ${props.join(', ')} }`;
  }

  function generateProperty(node) {
    const key = generateNode(node.key);
    const value = generateNode(node.value);
    return `${key}: ${value}`;
  }

  // === Assignment ===

  function generateAssignment(node) {
    const left = generateNode(node.left);
    const right = generateNode(node.right);

    // Check if variable is declared (for simple identifiers)
    if (node.left.type === 'Identifier') {
      const varName = node.left.name;
      if (!isDeclared(varName)) {
        const loc = node.location || {};
        const sourceLine = getSourceLine(source, loc.line);
        throw new GeneratorError(
          `Variable '${varName}' is not declared. Use 'set' to declare variables.`,
          filename,
          loc.line,
          loc.column,
          sourceLine
        );
      }
    }

    return `${indent()}${left} = ${right};`;
  }

  // === Set Statement (variable declaration) ===

  function generateSetStatement(node) {
    const left = generateNode(node.left);
    const right = generateNode(node.right);

    // Determine if this is a member access assignment (e.g., player.x = 100)
    if (node.left.type === 'MemberExpression') {
      declareVar(node.left.object.name);
      return `${indent()}let ${left} = ${right};`;
    }

    // Determine if this is an array access assignment (e.g., arr[0] = 10)
    if (node.left.type === 'ArrayAccess') {
      declareVar(node.left.object.name);
      return `${indent()}let ${left} = ${right};`;
    }

    // Regular variable declaration
    const varName = node.left.name;
    declareVar(varName);
    return `${indent()}let ${left} = ${right};`;
  }

  // === If Statement ===

  function generateIfStatement(node) {
    const condition = generateNode(node.condition);
    const lines = [];

    lines.push(`${indent()}if (${condition}) {`);
    pushScope();
    for (const stmt of node.consequent) {
      lines.push(generateStatement(stmt));
    }
    popScope();

    if (node.alternate) {
      lines.push(`${indent()}} else {`);
      pushScope();
      for (const stmt of node.alternate) {
        lines.push(generateStatement(stmt));
      }
      popScope();
      lines.push(`${indent()}}`);
    } else {
      lines.push(`${indent()}}`);
    }

    return lines.join('\n');
  }

  // === While Statement ===

  function generateWhileStatement(node) {
    const condition = generateNode(node.condition);
    const lines = [];

    lines.push(`${indent()}while (${condition}) {`);
    pushScope();
    for (const stmt of node.body) {
      lines.push(generateStatement(stmt));
    }
    popScope();

    lines.push(`${indent()}}`);

    return lines.join('\n');
  }

  // === For Statement ===

  function generateForStatement(node) {
    const lines = [];

    if (node.init !== null) {
      // Extract variable name from init assignment
      let varName = '';
      if (node.init.left && node.init.left.type === 'Identifier') {
        varName = node.init.left.name;
      }
      // Declare the loop variable in the scope
      if (varName) {
        declareVar(varName);
      }
      
      // Generate init as a declaration (add 'let')
      let init = '';
      if (varName) {
        const right = generateNode(node.init.right);
        init = `let ${varName} = ${right}`;
      }
      const condition = generateNode(node.condition);
      let update = generateNode(node.update);
      // Remove trailing semicolon and leading whitespace from init/update
      update = update.replace(/;$/, '').trim();
      lines.push(`${indent()}for (${init}; ${condition}; ${update}) {`);
    } else {
      const variable = generateNode(node.variable);
      const iterable = generateNode(node.iterable);
      lines.push(`${indent()}for (let ${variable} of ${iterable}) {`);
    }

    pushScope();
    for (const stmt of node.body) {
      lines.push(generateStatement(stmt));
    }
    popScope();

    lines.push(`${indent()}}`);

    return lines.join('\n');
  }

  // === Function Declaration ===

  function generateFunctionDeclaration(node) {
    const params = node.parameters.map(p => p.name).join(', ');
    const lines = [];

    lines.push(`${indent()}function ${node.name.name}(${params}) {`);
    pushScope();

    for (const param of node.parameters) {
      declareVar(param.name);
    }

    for (const stmt of node.body) {
      lines.push(generateStatement(stmt));
    }

    popScope();

    lines.push(`${indent()}}`);

    if (node.isPublic) {
      publicFunctions.push(node.name.name);
    }

    return lines.join('\n');
  }

  // === Return Statement ===

  function generateReturnStatement(node) {
    const arg = node.argument ? generateNode(node.argument) : '';
    return `${indent()}return ${arg};`;
  }

  // === Break Statement ===

  function generateBreakStatement() {
    return `${indent()}break;`;
  }

  // === Continue Statement ===

  function generateContinueStatement() {
    return `${indent()}continue;`;
  }

  // === Pass Statement ===

  function generatePass() {
    return `${indent()}// pass`;
  }

  // === Expression Statement ===

  function generateExpressionStatement(node) {
    const expr = generateNode(node.expression);
    return `${indent()}${expr};`;
  }

  function generate(source) {
    reset();
    return generateProgram(source);
  }

  return { generate };
}

module.exports = {
  GeneratorError,
  createGenerator,
};
