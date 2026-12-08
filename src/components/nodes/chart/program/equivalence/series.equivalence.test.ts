import { registerEquivalenceSuite, registerJsStepSuite } from "./matrix";

registerEquivalenceSuite("series", ["temporal-histogram", "line-chart", "multi-series-line", "area-chart"]);
registerJsStepSuite();
