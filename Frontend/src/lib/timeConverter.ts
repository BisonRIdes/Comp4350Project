const minutesPerSecond = 60
const secondsPerMinute = 60
const secondToMs = 1_000

export function computeTimeInMilliseconds(hour: number) {
    return hour * minutesPerSecond * secondsPerMinute * secondToMs
}