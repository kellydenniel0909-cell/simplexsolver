"use strict";

    const epsilon = 1e-9;
    const form = document.getElementById("solver-form");
    const result = document.getElementById("result");

    function cleanZero(value) {
      return Math.abs(value) < epsilon ? 0 : value;
    }

    function readValues() {
      const firstConstraint = parseConstraint(form.elements.namedItem("constraint1").value, 1);
      const secondConstraint = parseConstraint(form.elements.namedItem("constraint2").value, 2);
      const objective = parseExpression(form.elements.namedItem("objective").value, "objective");
      const values = {
        a1: firstConstraint.x,
        b1: firstConstraint.y,
        p1: firstConstraint.rhs,
        a2: secondConstraint.x,
        b2: secondConstraint.y,
        p2: secondConstraint.rhs,
        c1: objective.x,
        c2: objective.y
      };
      if (values.p1 < 0 || values.p2 < 0) {
        throw new Error("Right-hand sides must be nonnegative for this solver.");
      }
      return values;
    }

    function parseConstraint(source, lineNumber) {
      const separator = source.indexOf("<=");
      if (separator === -1 || separator !== source.lastIndexOf("<=")) {
        throw new Error(`Constraint ${lineNumber}: enter one "<=" between the expression and RHS, such as 2x + 3y <= 48.`);
      }

      const expression = source.slice(0, separator);
      const rhsText = source.slice(separator + 2).trim();
      const rhs = Number(rhsText);
      if (rhsText === "" || !Number.isFinite(rhs)) {
        throw new Error(`Constraint ${lineNumber}: enter a valid number after "<=".`);
      }

      return { ...parseExpression(expression, `constraint ${lineNumber}`), rhs };
    }

    function parseExpression(source, label) {
      const expression = source.replace(/\s+/g, "");
      if (expression === "") {
        throw new Error(`Enter an expression for the ${label}, such as 2x + 3y.`);
      }

      let position = 0;
      let x = 0;
      let y = 0;
      let termCount = 0;

      while (position < expression.length) {
        let sign = 1;
        if (expression[position] === "+" || expression[position] === "-") {
          sign = expression[position] === "-" ? -1 : 1;
          position++;
        } else if (termCount > 0) {
          throw new Error(`Check the ${label}: put a + or - between terms.`);
        }

        const term = /^(?:(\d+(?:\.\d*)?|\.\d+)\*?)?([xy])/i.exec(expression.slice(position));
        if (!term) {
          throw new Error(`Check the ${label}: use terms like 2x, -3y, x, or 0.5y.`);
        }

        const coefficient = term[1] === undefined ? 1 : Number(term[1]);
        if (!Number.isFinite(coefficient)) {
          throw new Error(`The ${label} contains a coefficient that is too large.`);
        }
        if (term[2].toLowerCase() === "x") {
          x += sign * coefficient;
        } else {
          y += sign * coefficient;
        }

        position += term[0].length;
        termCount++;
        if (position < expression.length
            && expression[position] !== "+"
            && expression[position] !== "-") {
          throw new Error(`Check the ${label}: put a + or - between terms.`);
        }
      }

      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error(`The ${label} contains coefficients that are too large.`);
      }
      return { x, y };
    }

    function pivot(tableau, pivotRow, pivotColumn) {
      const rhsColumn = 4;
      const pivotValue = tableau[pivotRow][pivotColumn];
      for (let column = 0; column <= rhsColumn; column++) {
        tableau[pivotRow][column] /= pivotValue;
      }

      for (let row = 0; row < tableau.length; row++) {
        if (row === pivotRow) continue;
        const factor = tableau[row][pivotColumn];
        for (let column = 0; column <= rhsColumn; column++) {
          tableau[row][column] = cleanZero(
            tableau[row][column] - factor * tableau[pivotRow][column]
          );
        }
      }
    }

    function solveSimplex(values) {
      const tableau = [
        [values.a1, values.b1, 1, 0, cleanZero(values.p1)],
        [values.a2, values.b2, 0, 1, cleanZero(values.p2)],
        [-values.c1, -values.c2, 0, 0, 0]
      ];
      const basicVariables = [2, 3];
      const trace = [{
        tableau: tableau.map((row) => row.slice()),
        basicVariables: basicVariables.slice()
      }];

      for (let iteration = 0; iteration < 1000; iteration++) {
        let enteringColumn = -1;
        for (let column = 0; column < 4; column++) {
          if (tableau[2][column] < -epsilon) {
            enteringColumn = column;
            break;
          }
        }

        if (enteringColumn === -1) {
          const solution = [0, 0, 0, 0];
          for (let row = 0; row < 2; row++) {
            solution[basicVariables[row]] = cleanZero(tableau[row][4]);
          }
          return {
            x: solution[0],
            y: solution[1],
            maximum: cleanZero(tableau[2][4]),
            pivots: iteration,
            trace,
            values
          };
        }

        let leavingRow = -1;
        let smallestRatio = Infinity;
        const ratios = [];
        for (let row = 0; row < 2; row++) {
          const pivotCandidate = tableau[row][enteringColumn];
          if (pivotCandidate <= epsilon) {
            ratios.push(null);
            continue;
          }

          const ratio = tableau[row][4] / pivotCandidate;
          ratios.push(cleanZero(ratio));
          if (
            ratio < smallestRatio - epsilon ||
            (Math.abs(ratio - smallestRatio) <= epsilon &&
              (leavingRow === -1 || basicVariables[row] < basicVariables[leavingRow]))
          ) {
            smallestRatio = ratio;
            leavingRow = row;
          }
        }

        if (leavingRow === -1) {
          throw new Error("The objective is unbounded: no constraint limits an improving variable.");
        }

        const pivotValue = tableau[leavingRow][enteringColumn];
        const leavingVariable = basicVariables[leavingRow];
        const tableauBeforePivot = tableau.map((row) => row.slice());
        const basicVariablesBeforePivot = basicVariables.slice();
        const eliminationFactors = tableau.map((row, index) =>
          index === leavingRow ? null : row[enteringColumn]
        );
        pivot(tableau, leavingRow, enteringColumn);
        basicVariables[leavingRow] = enteringColumn;
        trace.push({
          tableau: tableau.map((row) => row.slice()),
          basicVariables: basicVariables.slice(),
          tableauBeforePivot,
          basicVariablesBeforePivot,
          enteringVariable: enteringColumn,
          leavingVariable,
          leavingRow,
          pivotValue,
          eliminationFactors,
          ratios
        });
      }

      throw new Error("Stopped after 1,000 pivots; no result is reported.");
    }

    function formatDecimalAsFraction(value) {
      const sign = value < 0 ? "-" : "";
      const [coefficient, exponentText = "0"] = Math.abs(value).toString().split("e");
      const [integerPart, fractionalPart = ""] = coefficient.split(".");
      let numerator = BigInt(integerPart + fractionalPart);
      let denominator = 10n ** BigInt(fractionalPart.length);
      const exponent = Number(exponentText);

      if (exponent > 0) {
        numerator *= 10n ** BigInt(exponent);
      } else if (exponent < 0) {
        denominator *= 10n ** BigInt(-exponent);
      }

      let divisorNumerator = numerator;
      let divisorDenominator = denominator;
      while (divisorDenominator !== 0n) {
        [divisorNumerator, divisorDenominator] = [
          divisorDenominator,
          divisorNumerator % divisorDenominator
        ];
      }

      return `${sign}${numerator / divisorNumerator}/${denominator / divisorNumerator}`;
    }

    function formatNumber(value) {
      if (Number.isInteger(value) || !Number.isFinite(value)) {
        return new Intl.NumberFormat(undefined, {
          maximumFractionDigits: 6
        }).format(value);
      }

      const sign = value < 0 ? "-" : "";
      const absoluteValue = Math.abs(value);
      const maxDenominator = 1_000_000;
      let remainder = absoluteValue;
      let previousNumerator = 0;
      let numerator = 1;
      let previousDenominator = 1;
      let denominator = 0;
      let accurate = false;

      for (let iteration = 0; iteration < 32; iteration++) {
        const coefficient = Math.floor(remainder);
        const nextNumerator = coefficient * numerator + previousNumerator;
        const nextDenominator = coefficient * denominator + previousDenominator;
        if (nextDenominator > maxDenominator || nextNumerator > Number.MAX_SAFE_INTEGER) {
          break;
        }

        previousNumerator = numerator;
        numerator = nextNumerator;
        previousDenominator = denominator;
        denominator = nextDenominator;

        if (Math.abs(absoluteValue - numerator / denominator) < 1e-10 * absoluteValue) {
          accurate = true;
          break;
        }

        const fractionalPart = remainder - coefficient;
        if (fractionalPart === 0) {
          accurate = true;
          break;
        }
        remainder = 1 / fractionalPart;
      }

      return accurate
        ? `${sign}${numerator}/${denominator}`
        : formatDecimalAsFraction(value);
    }

    function formatRhs(value) {
      return formatNumber(value);
    }

    function formatDecimal(value) {
      return new Intl.NumberFormat(undefined, {
        maximumSignificantDigits: 10
      }).format(value);
    }

    function formatAnswer(value) {
      const decimal = Number.isInteger(value)
        ? ""
        : `<span class="answer-decimal">≈ ${formatDecimal(value)}</span>`;
      return `<strong>${formatNumber(value)}</strong>${decimal}`;
    }

    function formatGraphNumber(value) {
      const cleanValue = value === 0 ? 0 : value;
      return new Intl.NumberFormat(undefined, {
        minimumFractionDigits: 0,
        maximumSignificantDigits: 6
      }).format(cleanValue);
    }

    function escapeHtml(value) {
      return value.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[character]);
    }

    function formatLinearExpression(terms) {
      const visibleTerms = terms
        .map(({ coefficient, variable }) => ({
          coefficient: cleanZero(coefficient),
          variable
        }))
        .filter((term) => term.coefficient !== 0);

      if (visibleTerms.length === 0) return "0";
      return visibleTerms.map(({ coefficient, variable }, index) => {
        const magnitude = Math.abs(coefficient);
        const coefficientText = magnitude === 1 ? "" : formatNumber(magnitude);
        const term = `${coefficientText}${variable}`;
        if (index === 0) return coefficient < 0 ? `−${term}` : term;
        return `${coefficient < 0 ? " − " : " + "}${term}`;
      }).join("");
    }

    function renderLpModel(values) {
      const inputConstraint1 = escapeHtml(form.elements.namedItem("constraint1").value.trim());
      const inputConstraint2 = escapeHtml(form.elements.namedItem("constraint2").value.trim());
      const inputObjective = escapeHtml(form.elements.namedItem("objective").value.trim());
      const standardObjective = `${formatLinearExpression([
        { coefficient: 1, variable: "z" },
        { coefficient: -values.c1, variable: "x" },
        { coefficient: -values.c2, variable: "y" }
      ])} = 0`;
      const standardConstraint1 = `${formatLinearExpression([
        { coefficient: values.a1, variable: "x" },
        { coefficient: values.b1, variable: "y" },
        { coefficient: 1, variable: "s₁" }
      ])} = ${formatRhs(values.p1)}`;
      const standardConstraint2 = `${formatLinearExpression([
        { coefficient: values.a2, variable: "x" },
        { coefficient: values.b2, variable: "y" },
        { coefficient: 1, variable: "s₂" }
      ])} = ${formatRhs(values.p2)}`;

      const rows = [
        [inputObjective, standardObjective],
        [inputConstraint1, standardConstraint1],
        [inputConstraint2, standardConstraint2],
        ["x, y ≥ 0", "x, y, s₁, s₂ ≥ 0"]
      ];

      return `
        <section class="lp-model" aria-labelledby="lp-model-heading">
          <h3 id="lp-model-heading">LP Model</h3>
          ${rows.map(([input, standard]) => `
            <div class="lp-model-row">
              <span class="lp-model-input">${input}</span>
              <span class="lp-model-arrow" aria-label="becomes">&rarr;</span>
              <span class="lp-model-standard">${standard}</span>
            </div>
          `).join("")}
        </section>
      `;
    }

    function variableName(index) {
      return ["x", "y", "s₁", "s₂"][index];
    }

    function rowName(index) {
      return index === 2 ? "RZ" : `R${index + 1}`;
    }

    function renderEliminationTable(step) {
      const pivotRow = step.leavingRow;
      const operationOrder = [
        pivotRow,
        ...step.eliminationFactors
          .map((_, row) => row)
          .filter((row) => row !== pivotRow)
      ];
      const operations = operationOrder.map((row) => {
        const factor = step.eliminationFactors[row];
        if (row === pivotRow) {
          const pivotVariable = variableName(step.leavingVariable);
          return {
            row,
            heading: `${pivotVariable}(P${pivotVariable}) = ${variableName(step.enteringVariable)}`,
            factor: null
          };
        }
        const rowVariable = row === 2 ? "z" : variableName(step.basicVariablesBeforePivot[row]);
        const resultVariable = row === 2 ? "z" : variableName(step.basicVariables[row]);
        return {
          row,
          heading: `${rowVariable} − ${variableName(step.enteringVariable)}(P${rowVariable}) = ${resultVariable}`,
          factor
        };
      });

      const headings = operations.map((operation) =>
        `<th scope="col" class="operation-heading">${operation.heading}</th>`
      ).join("");

      const rows = Array.from({ length: 5 }, (_, column) => {
        const entryName = column === 4 ? "RHS" : variableName(column);
        const calculations = operations.map((operation) => {
          const before = step.tableauBeforePivot[operation.row][column];
          const after = step.tableau[operation.row][column];
          const format = column === 4 ? formatRhs : formatNumber;
          const calculation = operation.row === pivotRow
            ? `${format(before)}(1 ÷ ${formatNumber(step.pivotValue)}) = ${format(after)}`
            : `${format(before)} − ${format(step.tableau[pivotRow][column])}(${formatNumber(operation.factor)}) = ${format(after)}`;
          return `<td class="operation-calculation">${calculation}</td>`;
        }).join("");
        return `<tr><th scope="row" class="entry-name">${entryName}</th>${calculations}</tr>`;
      }).join("");

      return `
        <div class="tableau-scroll">
          <table class="tableau elimination-table">
            <thead><tr><th scope="col">Entry</th>${headings}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }

    function renderTableau(step, pivot = null) {
      const headings = ["Basis", "x", "y", "s₁", "s₂", "RHS", "Ratio"];
      const rows = step.tableau.map((row, index) => {
        const label = index === 2 ? "Z" : variableName(step.basicVariables[index]);
        const rowIsPivot = pivot && index === pivot.row;
        const cells = row.map((value, column) => {
          const classes = [];
          if (column === 4) classes.push("rhs");
          if (pivot && column === pivot.column) classes.push("pivot-column");
          if (rowIsPivot && column === pivot.column) classes.push("pivot-cell");
          return `<td${classes.length ? ` class="${classes.join(" ")}"` : ""}>${column === 4 ? formatRhs(value) : formatNumber(value)}</td>`;
        }).join("");
        const ratio = pivot && index < 2
          ? pivot.ratios[index] === null
            ? "—"
            : `<span class="ratio-calculation"><span>${formatRhs(step.tableau[index][4])} ÷ ${formatNumber(step.tableau[index][pivot.column])}</span><strong>= ${formatNumber(pivot.ratios[index])}</strong></span>`
          : "—";
        const ratioClass = [
          "ratio-column",
          pivot && index === pivot.row ? "chosen-ratio-cell" : ""
        ].filter(Boolean).join(" ");
        return `<tr${rowIsPivot ? ' class="pivot-row"' : ""}><th scope="row">${label}</th>${cells}<td class="${ratioClass}">${ratio}</td></tr>`;
      }).join("");

      return `
        <div class="tableau-scroll">
          <table class="tableau">
            <thead><tr>${headings.map((heading, index) =>
              `<th class="${[
                index === 5 ? "rhs" : "",
                index === 6 ? "ratio-column" : "",
                pivot && index - 1 === pivot.column ? "pivot-column" : ""
              ].filter(Boolean).join(" ")}">${heading}</th>`
            ).join("")}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
    }

    function renderTrace(trace, values) {
      return `
        <details class="tableau-steps" open>
          <summary>Solution Steps</summary>
          ${renderLpModel(values)}
          <p class="ratio-note">
            Choose the first negative coefficient in the Z row as the entering variable.
            Divide each eligible RHS by its value in that column; the smallest ratio selects
            the leaving row. Divide the pivot row by the pivot element, then eliminate that
            column from every other row.
          </p>
          ${trace.map((step, index) => {
            const pivotDescription = index === 0
              ? "Starting tableau, with slack variables s₁ and s₂ in the basis."
              : `Pivot: ${variableName(step.enteringVariable)} enters and
                 ${variableName(step.leavingVariable)} leaves
                 (pivot element ${formatNumber(step.pivotValue)}).`;
            const eliminationDescription = index === 0 ? "" : `
              <div class="elimination-steps">
                <p><strong>Pivot Elimination Steps</strong></p>
                <p class="ratio-note">Each row shows how one tableau entry changes for each row operation.</p>
                ${renderEliminationTable(step)}
              </div>
            `;
            const ratioDescription = index === 0 ? "" : `
              <p class="ratio-note"><strong>Ratio test</strong> (RHS ÷ ${variableName(step.enteringVariable)} column):</p>
              <ul class="ratio-list">
                ${step.ratios.map((ratio, row) => `
                  <li${row === step.leavingRow ? ' class="chosen-ratio"' : ""}>
                    Row ${row + 1} (${variableName(step.basicVariablesBeforePivot[row])}):
                    ${ratio === null
                      ? "not eligible (pivot-column value ≤ 0)"
                      : `${formatRhs(step.tableauBeforePivot[row][4])} ÷ ${formatNumber(step.tableauBeforePivot[row][step.enteringVariable])} = ${formatNumber(ratio)}${row === step.leavingRow ? " — smallest nonnegative ratio, so this row leaves" : ""}`}
                  </li>
                `).join("")}
              </ul>
            `;
            return `
              <section class="tableau-step">
                ${index === 0 ? "<h3>Initial tableau</h3>" : ""}
                <p class="pivot-note">${pivotDescription}</p>
                ${ratioDescription}
                ${index === 0 ? "" : `
                  <p class="ratio-note">Before pivot: highlighted column enters, highlighted row leaves, and their intersection is the pivot element.</p>
                  ${renderTableau({ tableau: step.tableauBeforePivot, basicVariables: step.basicVariablesBeforePivot }, {
                    row: step.leavingRow,
                    column: step.enteringVariable,
                    ratios: step.ratios
                  })}
                `}
                ${eliminationDescription}
                ${index === 0 ? renderTableau(step) : `<p class="ratio-note"><strong>Tableau after elimination:</strong></p>${renderTableau(step)}`}
              </section>
            `;
          }).join("")}
        </details>
      `;
    }

    function renderVerification(solution) {
      const { values, x, y, maximum } = solution;
      const checks = [
        {
          title: "Check 1",
          expression: `${formatNumber(values.a1)}x + ${formatNumber(values.b1)}y ≤ ${formatRhs(values.p1)}`,
          substituted: `${formatNumber(values.a1)}(${formatNumber(x)}) + ${formatNumber(values.b1)}(${formatNumber(y)}) ≤ ${formatRhs(values.p1)}`,
          sum: `${formatNumber(values.a1 * x)} + ${formatNumber(values.b1 * y)} = ${formatNumber(values.a1 * x + values.b1 * y)}`,
          final: `${formatNumber(values.a1 * x + values.b1 * y)} ≤ ${formatRhs(values.p1)}`,
          valid: values.a1 * x + values.b1 * y <= values.p1 + epsilon
        },
        {
          title: "Check 2",
          expression: `${formatNumber(values.a2)}x + ${formatNumber(values.b2)}y ≤ ${formatRhs(values.p2)}`,
          substituted: `${formatNumber(values.a2)}(${formatNumber(x)}) + ${formatNumber(values.b2)}(${formatNumber(y)}) ≤ ${formatRhs(values.p2)}`,
          sum: `${formatNumber(values.a2 * x)} + ${formatNumber(values.b2 * y)} = ${formatNumber(values.a2 * x + values.b2 * y)}`,
          final: `${formatNumber(values.a2 * x + values.b2 * y)} ≤ ${formatRhs(values.p2)}`,
          valid: values.a2 * x + values.b2 * y <= values.p2 + epsilon
        },
        {
          title: "Check 3",
          expression: `Z = ${formatNumber(values.c1)}x + ${formatNumber(values.c2)}y`,
          substituted: `${formatNumber(maximum)} = ${formatNumber(values.c1)}(${formatNumber(x)}) + ${formatNumber(values.c2)}(${formatNumber(y)})`,
          sum: `${formatNumber(maximum)} = ${formatNumber(values.c1 * x)} + ${formatNumber(values.c2 * y)}`,
          final: `${formatNumber(maximum)} = ${formatNumber(values.c1 * x + values.c2 * y)}`,
          valid: Math.abs(maximum - (values.c1 * x + values.c2 * y))
            <= epsilon * Math.max(1, Math.abs(maximum))
        }
      ];

      return `
        <section class="verification" aria-labelledby="verification-heading">
          <div class="section-heading">
            <h2 id="verification-heading">Verify the answer</h2>
            <span class="section-note">Substitute x, y, and Z to check each result</span>
          </div>
          <div class="verification-grid">
            ${checks.map((check) => `
              <article class="verification-card">
                <div>
                  <h3>${check.title}</h3>
                  <div class="verification-calculations">
                    <p><strong>${check.expression}</strong></p>
                    <p>${check.substituted}</p>
                    <p>${check.sum}</p>
                    <p>${check.final}</p>
                  </div>
                </div>
                <div class="verification-status${check.valid ? "" : " false"}">
                  ${check.valid ? "✓ True" : "✗ False"}
                </div>
              </article>
            `).join("")}
          </div>
        </section>
      `;
    }

    function renderGraph(solution) {
      const { values, x, y, maximum } = solution;
      const constraints = [
        { a: values.a1, b: values.b1, rhs: values.p1, label: "Constraint 1" },
        { a: values.a2, b: values.b2, rhs: values.p2, label: "Constraint 2" }
      ].map((constraint) => {
        const normalization = Math.max(
          Math.abs(constraint.a),
          Math.abs(constraint.b),
          Math.abs(constraint.rhs),
          1
        );
        return {
          ...constraint,
          a: constraint.a / normalization,
          b: constraint.b / normalization,
          rhs: constraint.rhs / normalization
        };
      });

      const intersections = [[0, 0]];
      constraints.forEach((constraint) => {
        if (constraint.a !== 0) intersections.push([constraint.rhs / constraint.a, 0]);
        if (constraint.b !== 0) intersections.push([0, constraint.rhs / constraint.b]);
      });

      for (let i = 0; i < constraints.length; i++) {
        for (let j = i + 1; j < constraints.length; j++) {
          const first = constraints[i];
          const second = constraints[j];
          const determinant = first.a * second.b - second.a * first.b;
          if (Math.abs(determinant) > epsilon) {
            intersections.push([
              (first.rhs * second.b - second.rhs * first.b) / determinant,
              (first.a * second.rhs - second.a * first.rhs) / determinant
            ]);
          }
        }
      }

      const feasible = intersections.filter(([pointX, pointY]) =>
        Number.isFinite(pointX) &&
        Number.isFinite(pointY) &&
        pointX >= 0 &&
        pointY >= 0 &&
        constraints.every((constraint) => {
          const xContribution = constraint.a * pointX;
          const yContribution = constraint.b * pointY;
          const tolerance = epsilon * Math.max(
            Math.abs(constraint.rhs),
            Math.abs(xContribution),
            Math.abs(yContribution),
            Number.MIN_VALUE
          );
          return xContribution + yContribution <= constraint.rhs + tolerance;
        })
      );
      if (Number.isFinite(x) && Number.isFinite(y)) feasible.push([x, y]);

      const maxCoordinate = Math.max(
        0,
        ...feasible.map(([pointX, pointY]) => Math.max(pointX, pointY))
      );
      let scale = maxCoordinate > 0 ? maxCoordinate * 1.12 : 1;
      if (!Number.isFinite(scale)) scale = maxCoordinate;
      if (scale === 0) scale = Number.MIN_VALUE;

      const width = 720;
      const height = 720;
      const margin = { top: 58, right: 58, bottom: 58, left: 58 };
      const plotWidth = width - margin.left - margin.right;
      const plotHeight = height - margin.top - margin.bottom;
      const xMin = 0;
      const xMax = scale;
      const yMin = 0;
      const yMax = scale;
      const toSvgX = (pointX) => margin.left + (pointX / scale) * plotWidth;
      const toSvgY = (pointY) => margin.top + plotHeight - (pointY / scale) * plotHeight;

      const centroid = feasible.reduce(
        (sum, point) => [sum[0] + point[0] / feasible.length, sum[1] + point[1] / feasible.length],
        [0, 0]
      );
      const uniqueFeasible = feasible.filter((point, index, points) =>
        points.findIndex((other) => {
          const xTolerance = 1e-12 * Math.max(Math.abs(other[0]), Math.abs(point[0]), Number.MIN_VALUE);
          const yTolerance = 1e-12 * Math.max(Math.abs(other[1]), Math.abs(point[1]), Number.MIN_VALUE);
          return Math.abs(other[0] - point[0]) <= xTolerance &&
            Math.abs(other[1] - point[1]) <= yTolerance;
        }) === index
      );
      const polygon = uniqueFeasible
        .sort((a, b) => Math.atan2(a[1] - centroid[1], a[0] - centroid[0]) -
          Math.atan2(b[1] - centroid[1], b[0] - centroid[0]))
        .map((point) => `${toSvgX(point[0])},${toSvgY(point[1])}`)
        .join(" ");

      const roughStep = scale / 10;
      const magnitude = 10 ** Math.floor(Math.log10(roughStep));
      const normalizedStep = roughStep / magnitude;
      const tickStep = (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10) * magnitude;
      const gridLines = [];
      const tickCount = Math.min(20, Math.ceil(scale / tickStep));
      for (let tick = 0; tick <= tickCount; tick++) {
        const value = Math.min(scale, tick * tickStep);
        const gridX = toSvgX(value);
        const gridY = toSvgY(value);
        gridLines.push(`
          <line x1="${gridX}" y1="${margin.top}" x2="${gridX}" y2="${margin.top + plotHeight}" stroke="#edf0f6" stroke-width="1"/>
          <line x1="${margin.left}" y1="${gridY}" x2="${margin.left + plotWidth}" y2="${gridY}" stroke="#edf0f6" stroke-width="1"/>
          ${value > 0 ? `<text x="${gridX}" y="${toSvgY(0) + 18}" text-anchor="middle" font-size="11" fill="#78859b">${formatGraphNumber(value)}</text>` : ""}
          ${value > 0 ? `<text x="${toSvgX(0) - 9}" y="${gridY + 4}" text-anchor="end" font-size="11" fill="#78859b">${formatGraphNumber(value)}</text>` : ""}
        `);
      }

      const constraintLines = constraints.map((constraint, index) => {
        const points = [];
        const scaledRhs = constraint.rhs / scale;
        if (constraint.b !== 0) {
          [0, 1].forEach((edgeX) => {
            const edgeY = (scaledRhs - constraint.a * edgeX) / constraint.b;
            if (Number.isFinite(edgeY) && edgeY >= 0 && edgeY <= 1) {
              points.push([edgeX * scale, edgeY * scale]);
            }
          });
        }
        if (constraint.a !== 0) {
          [0, 1].forEach((edgeY) => {
            const edgeX = (scaledRhs - constraint.b * edgeY) / constraint.a;
            if (Number.isFinite(edgeX) && edgeX >= 0 && edgeX <= 1) {
              points.push([edgeX * scale, edgeY * scale]);
            }
          });
        }
        const unique = points.filter((point, pointIndex, all) =>
          all.findIndex((other) => Math.abs(other[0] - point[0]) < epsilon &&
            Math.abs(other[1] - point[1]) < epsilon) === pointIndex
        );
        if (unique.length < 2) return "";
        const colors = ["#315fd5", "#dc6b3b"];
        return `
          <line x1="${toSvgX(unique[0][0])}" y1="${toSvgY(unique[0][1])}"
                x2="${toSvgX(unique[1][0])}" y2="${toSvgY(unique[1][1])}"
                stroke="${colors[index]}" stroke-width="3"/>
        `;
      }).join("");

      let objectiveLine = "";
      if (values.c1 !== 0 || values.c2 !== 0) {
          const objectivePoints = [];
          const scaledMaximum = maximum / scale;
          const objectiveNormalization = Math.max(Math.abs(values.c1), Math.abs(values.c2), Math.abs(scaledMaximum), 1);
          const objectiveX = values.c1 / objectiveNormalization;
          const objectiveY = values.c2 / objectiveNormalization;
          const objectiveRhs = scaledMaximum / objectiveNormalization;
          if (objectiveY !== 0) {
            const yAtZero = objectiveRhs / objectiveY;
            const yAtLeft = objectiveRhs / objectiveY;
            const yAtRight = (objectiveRhs - objectiveX) / objectiveY;
            if (Number.isFinite(yAtZero) && yAtZero >= 0 && yAtZero <= 1) objectivePoints.push([0, yAtZero * scale]);
            if (Number.isFinite(yAtLeft) && yAtLeft >= 0 && yAtLeft <= 1) objectivePoints.push([xMin, yAtLeft * scale]);
            if (Number.isFinite(yAtRight) && yAtRight >= 0 && yAtRight <= 1) objectivePoints.push([xMax, yAtRight * scale]);
          }
          if (objectiveX !== 0) {
            const xAtZero = objectiveRhs / objectiveX;
            const xAtBottom = objectiveRhs / objectiveX;
            const xAtTop = (objectiveRhs - objectiveY) / objectiveX;
            if (Number.isFinite(xAtZero) && xAtZero >= 0 && xAtZero <= 1) objectivePoints.push([xAtZero * scale, 0]);
            if (Number.isFinite(xAtBottom) && xAtBottom >= 0 && xAtBottom <= 1) objectivePoints.push([xAtBottom * scale, yMin]);
            if (Number.isFinite(xAtTop) && xAtTop >= 0 && xAtTop <= 1) objectivePoints.push([xAtTop * scale, yMax]);
        }
        if (objectivePoints.length >= 2) {
          objectiveLine = `
            <line x1="${toSvgX(objectivePoints[0][0])}" y1="${toSvgY(objectivePoints[0][1])}"
                  x2="${toSvgX(objectivePoints[1][0])}" y2="${toSvgY(objectivePoints[1][1])}"
                  stroke="#17834a" stroke-width="3" stroke-dasharray="9 7"/>
          `;
        }
      }

      return `
        <section class="graph-section" aria-labelledby="graph-heading">
          <div class="section-heading">
            <h2 id="graph-heading">Feasible region graph</h2>
            <span class="section-note">The green dashed line shows Z = ${formatNumber(maximum)}</span>
          </div>
          <div class="graph-wrap">
            <div class="desmos-layout">
              <div class="graph-canvas">
                <svg id="simplex-graph" viewBox="0 0 ${width} ${height}" role="img" aria-label="Graph of constraints and optimal solution">
                  ${gridLines.join("")}
                  ${constraintLines}
                  <polygon points="${polygon}" fill="#315fd5" fill-opacity="0.20" stroke="#315fd5" stroke-width="2"/>
                  ${objectiveLine}
                  <circle cx="${toSvgX(x)}" cy="${toSvgY(y)}" r="8" fill="#17834a" stroke="#fff" stroke-width="3"/>
                  <text x="${toSvgX(x) + 12}" y="${toSvgY(y) - 12}" font-size="13" font-weight="700" fill="#14763b">
                    Optimal (${formatNumber(x)}, ${formatNumber(y)})
                  </text>
                  <text x="${margin.left + plotWidth}" y="${margin.top + plotHeight + 42}" text-anchor="end" font-size="13" font-weight="700" fill="#34425e">x</text>
                  <text x="${margin.left - 38}" y="${margin.top + 12}" text-anchor="middle" font-size="13" font-weight="700" fill="#34425e">y</text>
                </svg>
              </div>
            </div>
          </div>
        </section>
      `;
    }

    function setupInteractiveGraph() {
      const svg = document.getElementById("simplex-graph");
      if (!svg) return;

      const initial = { x: 0, y: 0, width: 720, height: 720 };
      let view = { ...initial };
      let dragging = null;
      const scale = Number(svg.dataset.scale);
      const plotLeft = Number(svg.dataset.left);
      const plotRight = Number(svg.dataset.right);
      const plotTop = Number(svg.dataset.top);
      const plotBottom = Number(svg.dataset.bottom);
      const plotWidth = plotRight - plotLeft;
      const plotHeight = plotBottom - plotTop;
      const dataToSvgX = (dataX) => plotLeft + ((dataX / scale + 1) / 2) * plotWidth;
      const dataToSvgY = (dataY) => plotTop + plotHeight - ((dataY / scale + 1) / 2) * plotHeight;
      const svgToDataX = (svgX) => (((svgX - plotLeft) / plotWidth) * 2 - 1) * scale;
      const svgToDataY = (svgY) => (1 - ((svgY - plotTop) / plotHeight) * 2) * scale;

      const applyView = () => {
        svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.width} ${view.height}`);
        updateGrid();
      };

      const updateGrid = () => {
        const grid = svg.querySelector("#dynamic-grid");
        if (!grid) return;
        grid.replaceChildren();

        const visibleLeft = Math.max(view.x, plotLeft);
        const visibleRight = Math.min(view.x + view.width, plotRight);
        const visibleTop = Math.max(view.y, plotTop);
        const visibleBottom = Math.min(view.y + view.height, plotBottom);
        if (visibleLeft >= visibleRight || visibleTop >= visibleBottom) return;

        const visibleWidthRatio = (visibleRight - visibleLeft) / view.width;
        const visibleHeightRatio = (visibleBottom - visibleTop) / view.height;
        const roughStep = scale * Math.max(visibleWidthRatio, visibleHeightRatio) / 10;
        const magnitude = 10 ** Math.floor(Math.log10(Math.max(roughStep, 1)));
        const normalized = roughStep / magnitude;
        const niceNormalized = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
        const step = Math.max(1, niceNormalized * magnitude);

        const startX = Math.ceil(svgToDataX(visibleLeft) / step) * step;
        const endX = Math.floor(svgToDataX(visibleRight) / step) * step;
        const startY = Math.ceil(svgToDataY(visibleBottom) / step) * step;
        const endY = Math.floor(svgToDataY(visibleTop) / step) * step;

        for (let value = startX; value <= endX; value += step) {
          const gridX = dataToSvgX(value);
          const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          line.setAttribute("x1", gridX);
          line.setAttribute("y1", plotTop);
          line.setAttribute("x2", gridX);
          line.setAttribute("y2", plotBottom);
          line.setAttribute("stroke", "#edf0f6");
          line.setAttribute("stroke-width", "1");
          grid.appendChild(line);
        }

        for (let value = startY; value <= endY; value += step) {
          const gridY = dataToSvgY(value);
          const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
          line.setAttribute("x1", plotLeft);
          line.setAttribute("y1", gridY);
          line.setAttribute("x2", plotRight);
          line.setAttribute("y2", gridY);
          line.setAttribute("stroke", "#edf0f6");
          line.setAttribute("stroke-width", "1");
          grid.appendChild(line);
        }

        const axisX = dataToSvgX(0);
        const axisY = dataToSvgY(0);
        if (axisX >= plotLeft && axisX <= plotRight) {
          const xAxis = document.createElementNS("http://www.w3.org/2000/svg", "line");
          xAxis.setAttribute("x1", axisX);
          xAxis.setAttribute("y1", plotTop);
          xAxis.setAttribute("x2", axisX);
          xAxis.setAttribute("y2", plotBottom);
          xAxis.setAttribute("stroke", "#34425e");
          xAxis.setAttribute("stroke-width", "2");
          grid.appendChild(xAxis);
        }
        if (axisY >= plotTop && axisY <= plotBottom) {
          const yAxis = document.createElementNS("http://www.w3.org/2000/svg", "line");
          yAxis.setAttribute("x1", plotLeft);
          yAxis.setAttribute("y1", axisY);
          yAxis.setAttribute("x2", plotRight);
          yAxis.setAttribute("y2", axisY);
          yAxis.setAttribute("stroke", "#34425e");
          yAxis.setAttribute("stroke-width", "2");
          grid.appendChild(yAxis);
        }

        for (let value = startX; value <= endX; value += step) {
          if (value === 0) continue;
          const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
          label.setAttribute("x", dataToSvgX(value));
          label.setAttribute("y", Math.min(plotBottom - 6, Math.max(plotTop + 16, axisY + 18)));
          label.setAttribute("text-anchor", "middle");
          label.setAttribute("font-size", "11");
          label.setAttribute("fill", "#78859b");
          label.textContent = Math.abs(value) >= 1_000_000
            ? `${formatGraphNumber(value / 1_000_000)}M`
            : Math.abs(value) >= 1_000
              ? `${formatGraphNumber(value / 1_000)}K`
              : String(value);
          grid.appendChild(label);
        }

        for (let value = startY; value <= endY; value += step) {
          if (value === 0) continue;
          const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
          label.setAttribute("x", Math.min(plotRight - 9, Math.max(plotLeft + 9, axisX - 9)));
          label.setAttribute("y", dataToSvgY(value) + 4);
          label.setAttribute("text-anchor", "end");
          label.setAttribute("font-size", "11");
          label.setAttribute("fill", "#78859b");
          label.textContent = Math.abs(value) >= 1_000_000
            ? `${formatGraphNumber(value / 1_000_000)}M`
            : Math.abs(value) >= 1_000
              ? `${formatGraphNumber(value / 1_000)}K`
              : String(value);
          grid.appendChild(label);
        }
      };

      const getSvgPoint = (event) => {
        const point = svg.createSVGPoint();
        point.x = event.clientX;
        point.y = event.clientY;
        const matrix = svg.getScreenCTM();
        return matrix ? point.matrixTransform(matrix.inverse()) : { x: 0, y: 0 };
      };

      const zoom = (factor, center = null) => {
        const anchor = center || { x: view.x + view.width / 2, y: view.y + view.height / 2 };
        const newWidth = view.width * factor;
        const newHeight = newWidth;
        if (newWidth < 1 || newWidth > 1e9) return;

        view.x = anchor.x - (anchor.x - view.x) * (newWidth / view.width);
        view.y = anchor.y - (anchor.y - view.y) * (newHeight / view.height);
        view.width = newWidth;
        view.height = newHeight;
        applyView();
      };

      svg.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        dragging = {
          pointerId: event.pointerId,
          point: getSvgPoint(event),
          viewX: view.x,
          viewY: view.y
        };
        svg.setPointerCapture(event.pointerId);
        svg.classList.add("dragging");
      });

      svg.addEventListener("pointermove", (event) => {
        if (!dragging || dragging.pointerId !== event.pointerId) return;
        const point = getSvgPoint(event);
        view.x = dragging.viewX - (point.x - dragging.point.x);
        view.y = dragging.viewY - (point.y - dragging.point.y);
        applyView();
      });

      const stopDragging = (event) => {
        if (!dragging || dragging.pointerId !== event.pointerId) return;
        if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
        dragging = null;
        svg.classList.remove("dragging");
      };

      svg.addEventListener("pointerup", stopDragging);
      svg.addEventListener("pointercancel", stopDragging);

      svg.addEventListener("wheel", (event) => {
        event.preventDefault();
        zoom(event.deltaY < 0 ? 0.85 : 1.15, getSvgPoint(event));
      }, { passive: false });

      svg.addEventListener("dblclick", (event) => {
        event.preventDefault();
        view = { ...initial };
        applyView();
      });

      document.querySelectorAll("[data-graph-action]").forEach((button) => {
        button.addEventListener("click", () => {
          if (button.dataset.graphAction === "zoom-in") {
            zoom(0.85);
          } else if (button.dataset.graphAction === "zoom-out") {
            zoom(1.15);
          } else {
            view = { ...initial };
            applyView();
          }
        });
      });

      updateGrid();
    }

    function showResult(solution) {
      result.className = "result visible";
      result.innerHTML = `
        ${renderTrace(solution.trace, solution.values)}
        <h2>Optimal solution</h2>
        <div class="answer-grid">
          <div class="answer"><span class="answer-label">x</span>${formatAnswer(solution.x)}</div>
          <div class="answer"><span class="answer-label">y</span>${formatAnswer(solution.y)}</div>
          <div class="answer"><span class="answer-label">Maximum Z</span>${formatAnswer(solution.maximum)}</div>
        </div>
        <p class="iterations">Simplex pivots: ${solution.pivots}</p>
        ${renderVerification(solution)}
        ${renderGraph(solution)}
      `;
    }

    function showError(message) {
      result.className = "result visible error";
      result.textContent = message;
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      try {
        showResult(solveSimplex(readValues()));
      } catch (error) {
        showError(error.message);
      }
    });

    document.getElementById("example-button").addEventListener("click", () => {
      form.elements.namedItem("constraint1").value = "x + y <= 4";
      form.elements.namedItem("constraint2").value = "x <= 2";
      form.elements.namedItem("objective").value = "3x + 2y";
      showResult(solveSimplex(readValues()));
    });

    const headerTabs = document.querySelectorAll(".header-tab");
    const tabPanels = document.querySelectorAll(".tab-panel");
    headerTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        headerTabs.forEach((item) => {
          const selected = item === tab;
          item.classList.toggle("active", selected);
          item.setAttribute("aria-selected", selected ? "true" : "false");
        });
        tabPanels.forEach((panel) => {
          const selected = panel.id === tab.dataset.tab;
          panel.classList.toggle("active", selected);
          panel.hidden = !selected;
        });
      });
    });

    const themeToggle = document.getElementById("theme-toggle");
    themeToggle.addEventListener("click", () => {
      const darkMode = document.documentElement.dataset.theme !== "dark";
      document.documentElement.dataset.theme = darkMode ? "dark" : "light";
      themeToggle.setAttribute("aria-pressed", darkMode ? "true" : "false");
      themeToggle.setAttribute(
        "aria-label",
        darkMode ? "Switch to light mode" : "Switch to dark mode"
      );
      themeToggle.textContent = darkMode ? "☀️ Light" : "🌙 Dark";
    });

    const feedbackForm = document.getElementById("feedback-form");

    function readFeedback() {
      const name = document.getElementById("feedback-name").value.trim() || "Not provided";
      const rating = document.getElementById("feedback-rating").value;
      const message = document.getElementById("feedback-message").value.trim();
      return {
        subject: "Simplex Solver feedback",
        body: `Name: ${name}\nRating: ${rating}/5\n\nFeedback:\n${message}`
      };
    }

    feedbackForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!feedbackForm.reportValidity()) return;
      const feedback = readFeedback();
      const email = new URLSearchParams({
        subject: feedback.subject,
        body: feedback.body
      });
      const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      const emailUrl = isMobile
        ? `mailto:kellydenniel0909@gmail.com?${email.toString()}`
        : `https://mail.google.com/mail/?${new URLSearchParams({
          view: "cm",
          fs: "1",
          to: "kellydenniel0909@gmail.com",
          su: feedback.subject,
          body: feedback.body
        }).toString()}`;
      document.getElementById("feedback-status").classList.add("visible");
      if (isMobile) {
        window.location.href = emailUrl;
      } else {
        window.open(emailUrl, "_blank", "noopener,noreferrer");
      }
    });

