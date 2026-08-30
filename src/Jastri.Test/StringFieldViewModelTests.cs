using System.ComponentModel;
using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class StringFieldViewModelTests
{
    private const string DataJson = """
        { "title": "Hello", "count": 3 }
        """;

    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "title": {
              "type": "string",
              "title": "Site title",
              "description": "Shown in the tab",
              "minLength": 3
            },
            "count": { "type": "integer" }
          },
          "required": [ "title" ]
        }
        """;

    private static StringFieldViewModel TitleField(out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        return new StringFieldViewModel(document, document.Schema.Children[0], "/title");
    }

    [Fact]
    public void Value_Get_ReadsTheDocument()
    {
        StringFieldViewModel field = TitleField(out Document document);
        Assert.Equal("Hello", field.Value);
    }

    [Fact]
    public void Value_AfterDocumentEdit_ReadsTheNewText()
    {
        // The field caches nothing, so a write behind its back is still visible.
        StringFieldViewModel field = TitleField(out Document document);
        document.Set("/title", "Bye");
        Assert.Equal("Bye", field.Value);
    }

    [Fact]
    public void Value_Set_WritesThroughTheDocument()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "Bye";
        Assert.Equal("Bye", field.Value);
        Assert.True(document.CanUndo);
    }

    [Fact]
    public void Value_SetSameText_WritesNothing()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "Hello";
        Assert.False(document.CanUndo);
        Assert.False(document.IsDirty);
    }

    [Fact]
    public void Value_NonStringNode_ReadsTheRawText()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        var field = new StringFieldViewModel(document, document.Schema.Children[1], "/count");
        Assert.Equal("3", field.Value);
    }

    [Fact]
    public void Value_MissingPointer_ReadsEmpty()
    {
        Document document = Document.Parse("""{ }""", SchemaJson);
        var field = new StringFieldViewModel(document, document.Schema.Children[0], "/title");
        Assert.Equal("", field.Value);
    }

    [Fact]
    public void RefreshValue_Always_RaisesValueChanged()
    {
        StringFieldViewModel field = TitleField(out Document document);
        List<string?> raised = Recorded(field);
        field.RefreshValue();
        Assert.Contains(nameof(StringFieldViewModel.Value), raised);
    }

    [Fact]
    public void Label_FromSchema_UsesTheTitle()
    {
        StringFieldViewModel field = TitleField(out Document document);
        Assert.Equal("Site title", field.Label);
        Assert.Equal("Shown in the tab", field.Description);
        Assert.True(field.IsRequired);
    }

    [Fact]
    public void RefreshError_ValueBreaksARule_ReportsTheMessage()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        field.RefreshError();
        Assert.True(field.HasError);
        Assert.Equal("Must be at least 3 characters", field.Error);
    }

    [Fact]
    public void RefreshError_ValueIsGoodAgain_ClearsTheMessage()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        field.RefreshError();
        field.Value = "Hello";
        field.RefreshError();
        Assert.False(field.HasError);
        Assert.Null(field.Error);
    }

    [Fact]
    public void RefreshError_MessageChanges_RaisesErrorAndHasError()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        List<string?> raised = Recorded(field);
        field.RefreshError();
        Assert.Contains(nameof(StringFieldViewModel.Error), raised);
        Assert.Contains(nameof(StringFieldViewModel.HasError), raised);
    }

    [Fact]
    public void RefreshError_SameMessageTwice_RaisesOnce()
    {
        StringFieldViewModel field = TitleField(out Document document);
        field.Value = "ab";
        field.RefreshError();
        List<string?> raised = Recorded(field);
        field.RefreshError();
        Assert.Empty(raised);
    }


    // --- Multiline detection ---

    private const string PlainString = """{ "type": "string" }""";

    private static StringFieldViewModel MultilineField(string value, string propertySchema)
    {
        string dataJson = new JsonObject { ["text"] = value }.ToJsonString();
        string schemaJson = $$"""
            { "type": "object", "properties": { "text": {{propertySchema}} } }
            """;
        Document document = Document.Parse(dataJson, schemaJson);
        return new StringFieldViewModel(document, document.Schema.Children[0], "/text");
    }

    [Fact]
    public void IsMultiline_ShortValue_StartsShort()
    {
        StringFieldViewModel field = MultilineField("Hello", PlainString);
        Assert.False(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_LongValue_StartsTall()
    {
        StringFieldViewModel field = MultilineField(new string('d', 200), PlainString);
        Assert.True(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_ValueWithALineBreak_StartsTall()
    {
        StringFieldViewModel field = MultilineField("one\ntwo", PlainString);
        Assert.True(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_SchemaNamesTextarea_StartsTall()
    {
        StringFieldViewModel field = MultilineField(
            "Hello",
            """{ "type": "string", "x-widget": "textarea" }""");
        Assert.True(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_SchemaNamesAnotherWidget_StartsShort()
    {
        // The schema wins over the data.
        StringFieldViewModel field = MultilineField(
            new string('d', 200),
            """{ "type": "string", "x-widget": "colour" }""");
        Assert.False(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_SchemaAllowsALongString_StartsTall()
    {
        StringFieldViewModel field = MultilineField(
            "Hello",
            """{ "type": "string", "maxLength": 400 }""");
        Assert.True(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_SchemaCapsTheLength_StartsShort()
    {
        // The cap says the field is short, so the box stays short even when the data breaks the cap.
        StringFieldViewModel field = MultilineField(
            new string('d', 200),
            """{ "type": "string", "maxLength": 40 }""");
        Assert.False(field.IsMultiline);
    }

    [Fact]
    public void IsMultiline_Set_RaisesTheChange()
    {
        StringFieldViewModel field = MultilineField("Hello", PlainString);
        List<string?> raised = Recorded(field);
        field.IsMultiline = true;
        Assert.Contains(nameof(StringFieldViewModel.IsMultiline), raised);
    }

    [Fact]
    public void IsMultiline_SetTheSameFlag_RaisesNothing()
    {
        StringFieldViewModel field = MultilineField("Hello", PlainString);
        List<string?> raised = Recorded(field);
        field.IsMultiline = false;
        Assert.Empty(raised);
    }

    [Fact]
    public void IsMultiline_ValueGrowsLater_KeepsTheOpeningChoice()
    {
        // Detection runs once, when the field is built. The user toggles it after that.
        StringFieldViewModel field = MultilineField("Hello", PlainString);
        field.Value = new string('d', 200);
        Assert.False(field.IsMultiline);
    }

    private static List<string?> Recorded(INotifyPropertyChanged source)
    {
        List<string?> names = [];
        source.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        return names;
    }

    // --- Undo grouping ---

    private static StringFieldViewModel TypingField(out Document document)
    {
        document = Document.Parse("""{ "text": "" }""");
        return new StringFieldViewModel(document, document.Schema.Children[0], "/text");
    }

    private static void Type(StringFieldViewModel field, string text)
    {
        for (int index = 1; index <= text.Length; index++)
        {
            field.Value = text[..index];
        }
    }

    [Fact]
    public void Value_TypeOneWord_UndoesAsOneStep()
    {
        StringFieldViewModel field = TypingField(out Document document);
        Type(field, "hello");

        document.Undo();
        Assert.Equal("", field.Value);
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Value_TypeTwoWords_UndoesOneWordAtATime()
    {
        StringFieldViewModel field = TypingField(out Document document);
        Type(field, "hello world");

        document.Undo();
        Assert.Equal("hello ", field.Value);
        document.Undo();
        Assert.Equal("", field.Value);
    }

    [Fact]
    public void Value_TypeALineBreak_EndsTheStep()
    {
        StringFieldViewModel field = TypingField(out Document document);
        Type(field, "one\ntwo");

        document.Undo();
        Assert.Equal("one\n", field.Value);
    }

    [Fact]
    public void Value_SetTheWholeTextAtOnce_IsOneStep()
    {
        StringFieldViewModel field = TypingField(out Document document);
        field.Value = "a pasted sentence";

        document.Undo();
        Assert.Equal("", field.Value);
        Assert.False(document.CanUndo);
    }
}
