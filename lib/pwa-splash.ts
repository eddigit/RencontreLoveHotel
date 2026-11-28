/** iPhone launch screens: [CSS width, CSS height, pixel ratio]. One image per screen size, or iOS shows a white flash. */
export const IPHONE_SPLASH_SCREENS: Array<[number, number, number]> = [
  [440, 956, 3], [430, 932, 3], [402, 874, 3], [393, 852, 3], [428, 926, 3],
  [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2]
]

export const iphoneStartupImages = IPHONE_SPLASH_SCREENS.map(([width, height, ratio]) => ({
  url: `/splash/joug-${width * ratio}x${height * ratio}.png`,
  media: `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`
}))
