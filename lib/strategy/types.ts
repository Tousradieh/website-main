import type {
  edgeView,
  graphView,
  objectiveView,
  overviewView,
  unitView,
} from '../../workers/hammasir/src/strategy/views';
export type Graph = ReturnType<typeof graphView>;
export type VersionedGraph = Graph & { revision: string };
export type Objective = Graph['objectives'][number];
export type Edge = Graph['edges'][number];
export type ObjectiveDetail = NonNullable<ReturnType<typeof objectiveView>>;
export type EdgeDetail = NonNullable<ReturnType<typeof edgeView>>;
export type UnitDetail = NonNullable<ReturnType<typeof unitView>>;
export type Overview = ReturnType<typeof overviewView>;
