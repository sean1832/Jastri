using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class DateTimeFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "published": { "type": "string", "title": "Published", "format": "date-time" },
            "day": { "type": "string", "title": "Day", "format": "date" },
            "start": { "type": "string", "title": "Start", "format": "time" }
          }
        }
        """;

    private static DateTimeFieldViewModel Field(string key, string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        foreach (FieldSchema child in document.Schema.Children)
        {
            if (child.Key == key)
                return new DateTimeFieldViewModel(document, child, "/" + key);
        }
        throw new ArgumentException($"No such key: {key}", nameof(key));
    }

    private static string Stored(Document document, string key)
    {
        return document.Root[key]?.GetValue<string>() ?? "";
    }

    // --- Date and time together ---

    [Fact]
    public void Parts_Shown_FollowTheFormat()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document _);
        Assert.True(field.ShowDate);
        Assert.True(field.ShowTime);
    }

    [Fact]
    public void Date_Get_ReadsTheDocument()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document _);
        Assert.Equal(new DateTime(2026, 8, 28), field.Date);
    }

    [Fact]
    public void Time_Get_ReadsTheDocument()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document _);
        Assert.Equal("14:30", field.TimeText);
    }

    [Fact]
    public void Date_Set_KeepsTheClock()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);
        field.Date = new DateTime(2026, 9, 1);
        Assert.StartsWith("2026-09-01T14:30:00", Stored(document, "published"));
    }

    [Fact]
    public void Time_Set_KeepsTheDay()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);
        field.TimeText = "09:05";
        Assert.StartsWith("2026-08-28T09:05:00", Stored(document, "published"));
    }

    [Fact]
    public void Date_SetTheSameDay_WritesNothing()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);
        field.Date = field.Date;
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Date_SetNull_WritesNothing()
    {
        // A picker clears itself while it reloads. That must not wipe the data.
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);
        field.Date = null;
        Assert.Equal("2026-08-28T14:30:00+10:00", Stored(document, "published"));
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void TimeText_TextIsNotATime_KeepsTheDataAndReportsIt()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);

        field.TimeText = "half past";

        Assert.False(document.CanUndo);
        Assert.Equal("2026-08-28T14:30:00+10:00", Stored(document, "published"));
        Assert.Equal("half past", field.TimeText);   // the typed text stays so it can be corrected
        Assert.True(field.HasTimeError);
    }

    [Fact]
    public void TimeText_GoodTextAfterBad_ClearsTheMessage()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);
        field.TimeText = "half past";

        field.TimeText = "09:05";

        Assert.False(field.HasTimeError);
        Assert.Null(field.TimeError);
        Assert.Equal("09:05", field.TimeText);
        Assert.StartsWith("2026-08-28T09:05:00", Stored(document, "published"));
    }

    [Fact]
    public void RefreshValue_AfterBadText_DropsTheTypedText()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document _);
        field.TimeText = "half past";

        field.RefreshValue();

        Assert.False(field.HasTimeError);
        Assert.Equal("14:30", field.TimeText);
    }

    [Fact]
    public void TimeText_ClockOutOfRange_WritesNothing()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);

        field.TimeText = "10:90";
        Assert.False(document.CanUndo);
        Assert.True(field.HasTimeError);

        field.TimeText = "25:00";
        Assert.False(document.CanUndo);
        Assert.True(field.HasTimeError);

        field.TimeText = "23:59";
        Assert.True(document.CanUndo);
        Assert.False(field.HasTimeError);
    }

    [Fact]
    public void Parts_TextIsNotADate_ReadNull()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "soon" }""", out Document _);
        Assert.Null(field.Date);
        Assert.Equal("", field.TimeText);
    }

    [Fact]
    public void Parts_NotText_ReadNull()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": 5 }""", out Document _);
        Assert.Null(field.Date);
        Assert.Equal("", field.TimeText);
    }

    [Fact]
    public void Parts_MissingKey_ReadNull()
    {
        DateTimeFieldViewModel field = Field("published", """{ }""", out Document _);
        Assert.Null(field.Date);
        Assert.Equal("", field.TimeText);
    }

    [Fact]
    public void Date_SetOnAMissingKey_AddsTheKey()
    {
        DateTimeFieldViewModel field = Field("published", """{ }""", out Document document);
        field.Date = new DateTime(2026, 9, 1);
        Assert.StartsWith("2026-09-01T00:00:00", Stored(document, "published"));
    }

    [Fact]
    public void Date_AfterUndo_ReadsTheOldDay()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document document);
        field.Date = new DateTime(2026, 9, 1);
        document.Undo();
        Assert.Equal(new DateTime(2026, 8, 28), field.Date);
    }

    [Fact]
    public void RefreshValue_Always_RaisesBothParts()
    {
        DateTimeFieldViewModel field = Field("published", """{ "published": "2026-08-28T14:30:00+10:00" }""", out Document _);
        List<string?> names = [];
        field.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        field.RefreshValue();
        Assert.Equal([nameof(DateTimeFieldViewModel.Date), nameof(DateTimeFieldViewModel.TimeText)], names);
    }

    // --- Date only ---

    [Fact]
    public void DateFormat_Always_HidesTheClock()
    {
        DateTimeFieldViewModel field = Field("day", """{ "day": "2026-08-28" }""", out Document _);
        Assert.True(field.ShowDate);
        Assert.False(field.ShowTime);
    }

    [Fact]
    public void DateFormat_Get_ReadsTheDay()
    {
        DateTimeFieldViewModel field = Field("day", """{ "day": "2026-08-28" }""", out Document _);
        Assert.Equal(new DateTime(2026, 8, 28), field.Date);
    }

    [Fact]
    public void DateFormat_Set_WritesJustTheDay()
    {
        DateTimeFieldViewModel field = Field("day", """{ "day": "2026-08-28" }""", out Document document);
        field.Date = new DateTime(2026, 9, 1);
        Assert.Equal("2026-09-01", Stored(document, "day"));
    }

    // --- Time only ---

    [Fact]
    public void TimeFormat_Always_HidesTheCalendar()
    {
        DateTimeFieldViewModel field = Field("start", """{ "start": "14:30:00" }""", out Document _);
        Assert.False(field.ShowDate);
        Assert.True(field.ShowTime);
    }

    [Fact]
    public void TimeFormat_Get_ReadsTheClock()
    {
        DateTimeFieldViewModel field = Field("start", """{ "start": "14:30:00" }""", out Document _);
        Assert.Equal("14:30", field.TimeText);
    }

    [Fact]
    public void TimeFormat_ShortText_ReadsTheClock()
    {
        DateTimeFieldViewModel field = Field("start", """{ "start": "9:05" }""", out Document _);
        Assert.Equal("09:05", field.TimeText);
    }

    [Fact]
    public void TimeFormat_Set_WritesJustTheClock()
    {
        DateTimeFieldViewModel field = Field("start", """{ "start": "14:30:00" }""", out Document document);
        field.TimeText = "09:05";
        Assert.Equal("09:05:00", Stored(document, "start"));
    }

    // --- Through the form ---

    [Fact]
    public void Form_StringWithADateFormat_GetsThePickers()
    {
        Document document = Document.Parse("""{ "published": "2026-08-28T14:30:00+10:00" }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        Assert.IsType<DateTimeFieldViewModel>(form.Fields[0]);
    }

    [Fact]
    public void Form_StringWithAnotherFormat_GetsTheTextBox()
    {
        Document document = Document.Parse(
            """{ "email": "a@b.com" }""",
            """{ "type": "object", "properties": { "email": { "type": "string", "format": "email" } } }""");
        using var form = new DocumentViewModel(document);
        Assert.IsType<StringFieldViewModel>(form.Fields[0]);
    }
}
