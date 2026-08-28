using System;
using System.Globalization;
using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Desktop.ViewModels;

/// <summary>
/// A day, a clock time, or both, stored as ISO 8601 text.
/// </summary>
public sealed class DateTimeFieldViewModel : FieldViewModel
{
    private const string DayFormat = "yyyy-MM-dd";
    private const string ClockFormat = "HH:mm:ss";
    private const string ClockShortFormat = "HH:mm";
    private const string MomentFormat = "yyyy-MM-ddTHH:mm:sszzz";
    
    // Handwritten data is looser than what we write back, so accept a short clock too.
    private static readonly string[] ClockPatterns = [@"hh\:mm\:ss", @"h\:mm\:ss", @"hh\:mm", @"h\:mm"];
    
    /// <summary>
    /// True when the form shows the calendar.
    /// </summary>
    public bool ShowDate { get; }

    /// <summary>
    /// True when the form shows the clock.
    /// </summary>
    public bool ShowTime { get; }
    
    /// <summary>
    /// Creates a date field bound to one pointer.
    /// </summary>
    /// <param name="document">The document the field reads and writes.</param>
    /// <param name="schema">The rules for this field.</param>
    /// <param name="pointer">The JSON Pointer of the value.</param>
    public DateTimeFieldViewModel(Document document, FieldSchema schema, string pointer)
        : base(document, schema, pointer)
    {
        ShowDate = schema.Format != "time";   // hide the calendar only for time-only
        ShowTime = schema.Format != "date";   // hide the clock only for date-only
    }
    
    /// <summary>
    /// The day in the calendar, or null when the data holds no readable date.
    /// </summary>
    public DateTime? Date
    {
        get
        {
            if (!TryRead(out DateTimeOffset moment))
                return null;
            return moment.Date;
        }
        set
        {
            if (value is not { } day)
                return;   // a picker clears itself while it reloads, that must not wipe the data
            if (Date == value)
                return;

            DateTimeOffset current = Current();
            WriteMoment(new DateTimeOffset(
                day.Year, day.Month, day.Day,
                current.Hour, current.Minute, current.Second,
                current.Offset));
        }
    }
    
    /// <summary>
    /// The clock time in 24 hour hh:mm form, or an empty string when the data holds no readable time.
    /// </summary>
    public string TimeText
    {
        get
        {
            if (!TryRead(out DateTimeOffset moment))
                return "";
            return moment.ToString(ClockShortFormat, CultureInfo.InvariantCulture);
        }
        set
        {
            if (!TimeSpan.TryParseExact(value.Trim(), ClockPatterns, CultureInfo.InvariantCulture, out TimeSpan clock))
            {
                RaisePropertyChanged();   // the box still holds the bad text, so send the stored time back
                return;
            }
            if (TryRead(out DateTimeOffset stored) && stored.TimeOfDay == clock)
                return;

            DateTimeOffset current = Current();
            WriteMoment(new DateTimeOffset(
                current.Year, current.Month, current.Day,
                clock.Hours, clock.Minutes, clock.Seconds,
                current.Offset));
        }
    }
    
    public override void RefreshValue()
    {
        RaisePropertyChanged(nameof(Date));
        RaisePropertyChanged(nameof(TimeText));
    }
    
    // The value already in the data, or today at midnight when the data holds nothing usable.
    private DateTimeOffset Current()
    {
        if (TryRead(out DateTimeOffset moment))
            return moment;

        DateTimeOffset now = DateTimeOffset.Now;
        return new DateTimeOffset(now.Year, now.Month, now.Day, 0, 0, 0, now.Offset);
    }

    private bool TryRead(out DateTimeOffset moment)
    {
        moment = default;
        JsonNode? node = JsonPointer.Resolve(Document.Root, Pointer);
        if (node is not JsonValue value || !value.TryGetValue(out string? text))
            return false;
        
        // a clock along has no day, parsed onto a fixed day and only its time part is read
        if (!ShowDate)
        {
            if (!TimeSpan.TryParseExact(text, ClockPatterns, CultureInfo.InvariantCulture, out TimeSpan clock))
                return false;
            moment = new DateTimeOffset(1, 1, 1, clock.Hours, clock.Minutes, clock.Seconds, TimeSpan.Zero);
            return true;
        }

        return DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out moment);
    }
    
    private void WriteMoment(DateTimeOffset moment)
    {
        if (!ShowDate)
        {
            Write(moment.ToString(ClockFormat, CultureInfo.InvariantCulture));
            return;
        }
        if (!ShowTime)
        {
            Write(moment.ToString(DayFormat, CultureInfo.InvariantCulture));
            return;
        }
        Write(moment.ToString(MomentFormat, CultureInfo.InvariantCulture));
    }
}