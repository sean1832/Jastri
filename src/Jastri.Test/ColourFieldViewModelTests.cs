using Avalonia.Media;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class ColourFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "accent": { "type": "string", "title": "Accent", "x-widget": "colour" },
            "brand": { "type": "string", "title": "Brand", "format": "color" }
          }
        }
        """;

    private static ColourFieldViewModel Field(string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        return new ColourFieldViewModel(document, document.Schema.Children[0], "/accent");
    }

    private static string Stored(Document document)
    {
        return document.Root["accent"]?.GetValue<string>() ?? "";
    }

    private static Color Painted(IBrush brush)
    {
        return ((ISolidColorBrush)brush).Color;
    }

    // --- Reading ---

    [Fact]
    public void Text_Get_ReadsTheDocument()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document _);
        Assert.Equal("#3B82F6", field.Text);
    }

    [Fact]
    public void Text_MissingKey_ReadsEmpty()
    {
        ColourFieldViewModel field = Field("""{ }""", out Document _);
        Assert.Equal("", field.Text);
    }

    [Fact]
    public void Swatch_Get_PaintsTheColour()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document _);
        Assert.Equal(Color.FromArgb(0xFF, 0x3B, 0x82, 0xF6), Painted(field.Swatch));
    }

    [Fact]
    public void Swatch_TextIsNotAColour_IsSeeThrough()
    {
        ColourFieldViewModel field = Field("""{ "accent": "banana" }""", out Document _);
        Assert.Equal(Colors.Transparent, Painted(field.Swatch));
    }

    [Fact]
    public void Colour_Get_ReadsTheAlpha()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F680" }""", out Document _);
        Assert.Equal(Color.FromArgb(0x80, 0x3B, 0x82, 0xF6), field.Colour);
    }

    [Fact]
    public void Colour_TextIsNotAColour_ReadsBlack()
    {
        ColourFieldViewModel field = Field("""{ "accent": "banana" }""", out Document _);
        Assert.Equal(Colors.Black, field.Colour);
    }

    // --- Writing text ---

    [Fact]
    public void Text_ShortHex_Doubles()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "#abc";
        Assert.Equal("#AABBCC", Stored(document));
    }

    [Fact]
    public void Text_ShortHexWithAlpha_Doubles()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "#abcd";
        Assert.Equal("#AABBCCDD", Stored(document));
    }

    [Fact]
    public void Text_NamedColour_WritesHex()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "red";
        Assert.Equal("#FF0000", Stored(document));
    }

    [Fact]
    public void Text_AlphaInTheHex_KeepsTheAlpha()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "#3b82f680";
        Assert.Equal("#3B82F680", Stored(document));
    }

    [Fact]
    public void Text_FullyOpaque_DropsTheAlpha()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#000000" }""", out Document document);
        field.Text = "#3B82F6FF";
        Assert.Equal("#3B82F6", Stored(document));
    }

    [Fact]
    public void Text_SetTheSameColour_WritesNothing()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "#3B82F6";
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Text_SetOnAMissingKey_AddsTheKey()
    {
        ColourFieldViewModel field = Field("""{ }""", out Document document);
        field.Text = "#3B82F6";
        Assert.Equal("#3B82F6", Stored(document));
    }

    // --- Bad text ---

    [Theory]
    [InlineData("banana")]
    [InlineData("#GGGGGG")]
    [InlineData("#12345")]
    [InlineData("#1234567")]
    [InlineData("")]
    public void Text_CannotBeRead_KeepsTheDataAndReportsIt(string typed)
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);

        field.Text = typed;

        Assert.False(document.CanUndo);
        Assert.Equal("#3B82F6", Stored(document));
        Assert.Equal(typed, field.Text);   // the typed text stays so it can be corrected
        Assert.True(field.HasColourError);
    }

    [Fact]
    public void Text_GoodTextAfterBad_ClearsTheMessage()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "banana";

        field.Text = "#FF0000";

        Assert.False(field.HasColourError);
        Assert.Null(field.ColourError);
        Assert.Equal("#FF0000", Stored(document));
    }

    // --- The picker ---

    [Fact]
    public void Colour_Set_WritesHex()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Colour = Color.FromArgb(0x80, 0xFF, 0x00, 0x00);
        Assert.Equal("#FF000080", Stored(document));
    }

    [Fact]
    public void Colour_SetTheSameColour_WritesNothing()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Colour = Color.FromArgb(0xFF, 0x3B, 0x82, 0xF6);
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Colour_SetManyTimes_IsOneUndoStep()
    {
        // a drag across the spectrum fires on every pixel, so the whole drag must undo at once
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);

        field.Colour = Colors.Red;
        field.Colour = Colors.Green;
        field.Colour = Colors.Blue;
        document.Undo();

        Assert.Equal("#3B82F6", Stored(document));
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Colour_SetAfterBadText_ClearsTheMessage()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document document);
        field.Text = "banana";

        field.Colour = Colors.Red;

        Assert.False(field.HasColourError);
        Assert.Equal("#FF0000", Stored(document));
    }

    // --- Refresh ---

    [Fact]
    public void RefreshValue_Always_RaisesEveryPart()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document _);
        List<string?> names = [];
        field.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);

        field.RefreshValue();

        Assert.Equal(
            [
                nameof(ColourFieldViewModel.Text),
                nameof(ColourFieldViewModel.Swatch),
                nameof(ColourFieldViewModel.Colour),
            ],
            names);
    }

    [Fact]
    public void RefreshValue_AfterBadText_DropsTheTypedText()
    {
        ColourFieldViewModel field = Field("""{ "accent": "#3B82F6" }""", out Document _);
        field.Text = "banana";

        field.RefreshValue();

        Assert.False(field.HasColourError);
        Assert.Equal("#3B82F6", field.Text);
    }

    // --- Through the form ---

    [Fact]
    public void Form_WidgetHint_GetsTheColourField()
    {
        Document document = Document.Parse("""{ "accent": "#3B82F6" }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        Assert.IsType<ColourFieldViewModel>(form.Fields[0]);
    }

    [Fact]
    public void Form_FormatHint_GetsTheColourField()
    {
        Document document = Document.Parse("""{ "brand": "#3B82F6" }""", SchemaJson);
        using var form = new DocumentViewModel(document);
        Assert.IsType<ColourFieldViewModel>(form.Fields[1]);
    }
}
