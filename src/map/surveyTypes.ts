import type {
  DataQualityIssue,
  ProcessedBuilding,
  ProcessedLandUse,
  ProcessedLandmark,
  ProcessedRoad,
} from './geospatialTypes';

export interface SurveyLayerVisibility {
  roads: boolean;
  buildings: boolean;
  landUse: boolean;
  corridors: boolean;
  landmarks: boolean;
  bounds: boolean;
  qualityIssues: boolean;
}

export const DEFAULT_SURVEY_LAYERS: SurveyLayerVisibility = {
  roads: true,
  buildings: true,
  landUse: true,
  corridors: true,
  landmarks: true,
  bounds: true,
  qualityIssues: true,
};

export type SelectedSurveyFeature =
  | {
      kind: 'road';
      feature: ProcessedRoad;
      issues: DataQualityIssue[];
    }
  | {
      kind: 'building';
      feature: ProcessedBuilding;
      issues: DataQualityIssue[];
    }
  | {
      kind: 'landuse';
      feature: ProcessedLandUse;
      issues: DataQualityIssue[];
    }
  | {
      kind: 'landmark';
      feature: ProcessedLandmark;
      issues: DataQualityIssue[];
    }
  | {
      kind: 'issue';
      issue: DataQualityIssue;
    };
