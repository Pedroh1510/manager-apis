export interface QualityProfile {
  id: number
  name: string
}

/** The quality profile of one series, next to every profile it could move to. */
export interface SeriesProfile {
  title: string
  profileId: number
  profiles: QualityProfile[]
}

export interface SeriesProfileName {
  seriesId: number
  profileName: string
}
